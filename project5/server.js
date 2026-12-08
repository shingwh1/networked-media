// to find "NEW" for sessions, search "NEW:" in the file
const express = require("express");
const multer = require("multer");
const nedb = require("@seald-io/nedb");
const nunjucks = require("nunjucks");
const cookieParser = require("cookie-parser");
const bcrypt = require("bcrypt");
const expressSession = require("express-session");
const nedbSession = require("nedb-promises-session-store");

const app = express();
const upload = multer({
  dest: "public/uploads/user-uploads",
});
const database = new nedb({
  filename: "database.db",
  autoload: true,
});
const userdb = new nedb({
  filename: "userdb.db",
  autoload: true,
});
const recdb = new nedb({
  filename: "recdb.db",
  autoload: true,
});
const reviewdb = new nedb({
  filename: "reviewdb.db",
  autoload: true,
});
//configure nunjucks and add time tracking
const nunjucksEnv = nunjucks.configure("views", {
  autoescape: true,
  express: app,
  noCache: true,
});

//timestamp
nunjucksEnv.addFilter("datetime", (timestamp, format) => {
  if (!timestamp) return "";

  let options = {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  };

  if (format === "monthYear") {
    options = { month: "long", year: "numeric" };
  }

  options.timeZone = "America/New_York";
  return new Date(timestamp).toLocaleString("en-US", options);
});
// NEW: adding sessions
const nedbSessionInit = nedbSession({
  connect: expressSession,
  filename: "sessions.txt",
});

app.use(express.static("public"));
app.use(express.urlencoded({ extended: true }));
app.set("view engine", "njk");
app.use(cookieParser());

// NEW: middleware for session
app.use(
  expressSession({
    store: nedbSessionInit,
    cookie: {
      maxAge: 1000 * 60 * 60 * 24 * 365, // arbitrary amount of time in future
    },
    secret: "supersecret12345",
  }),
);
app.use((req, res, next) => {
  //makes loggedIn and id available for all templates
  res.locals.loggedIn = req.session.loggedInUser;
  res.locals.id = req.session._id;
  next();
});

//calculate average rating
function updateAverage(placeId, done) {
  reviewdb.find({ placeId: placeId }, (err, allReviews) => {
    let total = 0;
    allReviews.forEach((review) => {
      total += review.rating;
    });
    let average = Math.round((total / allReviews.length) * 10) / 10; // 1 dec

    recdb.update(
      { _id: placeId },
      { $set: { averageRating: average, reviewCount: allReviews.length } },
      {},
      done,
    );
  });
}

//ROUTES ROUTES ROUTES

app.get("/", (req, res) => {
  let totalVisits = 1;

  if (req.cookies.visits) {
    let convertToNumber = parseInt(req.cookies.visits);
    totalVisits = convertToNumber + 1;
  }

  res.cookie("visits", totalVisits, {
    expires: new Date(Date.now() + 100 * 365 * 24 * 60 * 60 * 1000),
  });

  // NEW: get all places, newest first
  recdb
    .find({})
    .sort({ timestamp: -1 })
    .exec((err, places) => {
      //render moved inside, so it waits for the places
      res.render("home.njk", {
        serverData: totalVisits,
        loggedIn: req.session.loggedInUser,
        id: req.session._id,
        places: places || [], //send them to the template
      });
    });
});

app.get("/signup", (req, res) => {
  res.render("signup.njk", { loggedIn: req.session.loggedInUser });
});

// NEW: added route parameter of :id
app.get("/profile/:id", (req, res) => {
  console.log(req.params.id);

  // look up the user whose id is in the URL
  userdb.findOne({ _id: req.params.id }, (err, foundUser) => {
    if (err || foundUser == null) {
      return res.redirect("/");
    }

    // get that user's submissions, newest first
    recdb
      .find({ userId: req.params.id })
      .sort({ timestamp: -1 })
      .exec((err, submissions) => {
        // get this user's reviews
        reviewdb
          .find({ userId: req.params.id })
          .sort({ timestamp: -1 })
          .exec((err, reviews) => {
            res.render("profile.njk", {
              loggedIn: req.session.loggedInUser,
              id: req.session._id,
              profileName: foundUser.username,
              submissions: submissions || [],
              reviews: reviews || [], // NEW: the list for the loop
              reviewCount: reviews ? reviews.length : 0, // count from the list
              createdAt: foundUser.createdAt,
            });
          });
      });
  });
});

app.post("/register", (req, res) => {
  let encryptedPassword = bcrypt.hashSync(req.body.pass, 10);

  let userToBeAdded = {
    username: req.body.username,
    password: encryptedPassword,
    createdAt: Date.now(),
  };

  userdb.insert(userToBeAdded, (err, insertedUser) => {
    res.redirect("/login");
  });
});

app.get("/login", (req, res) => {
  res.render("login.njk");
});

// NEW: add logout by deleting the user from the session
app.get("/logout", (req, res) => {
  delete req.session.loggedInUser;
  delete req.session._id;
  res.redirect("/login");
});

//about-submit
app.get("/about", (req, res) => {
  res.render("about-submit.njk");
});

app.post("/submitted", upload.single("image"), (req, res) => {
  //checks for whether user is logged in
  if (!req.session.loggedInUser) {
    return res.redirect("/login");
  }

  let userSubmission = {
    name: req.body.placeName,
    location: req.body.location,
    distance: Number(req.body.distance),
    type: [].concat(req.body.type || []),
    cuisine: [].concat(req.body.cuisine || []),
    timestamp: Date.now(),
    lat: Number(req.body.lat),
    lng: Number(req.body.lng),
    userId: req.session._id, // NEW: who submitted it
    username: req.session.loggedInUser, // NEW: optional, handy for showing "posted by"
  };

  if (req.file) {
    userSubmission.image = "/uploads/user-uploads/" + req.file.filename;
  }

  //USER REC DB SUBMISSION STUFF
  recdb.insert(userSubmission, (error, newPlace) => {
    if (error) {
      console.log(error);
      return res.send("error, data was not added");
    }

    let firstReview = {
      placeId: newPlace._id,
      placeName: newPlace.name,
      rating: Number(req.body.rating),
      review: req.body.review,
      userId: req.session._id,
      username: req.session.loggedInUser,
      timestamp: Date.now(),
    };

    reviewdb.insert(firstReview, () => {
      updateAverage(newPlace._id, () => {
        res.redirect("/place/" + newPlace._id);
      });
    });
  });
});

app.get("/get-data", (req, res) => {
  recdb.find({}, (err, places) => {
    console.log(places);
    res.json(places);
  });
});

//place detail page
//place detail page
app.get("/place/:id", (req, res) => {
  recdb.findOne({ _id: req.params.id }, (err, foundPlace) => {
    if (err || foundPlace == null) {
      return res.redirect("/");
    }

    reviewdb
      .find({ placeId: req.params.id })
      .sort({ timestamp: -1 })
      .exec((err, reviews) => {
        reviews = reviews || [];

        // the ids of everyone who reviewed this place
        const reviewerIds = reviews.map((review) => review.userId);

        //all reviews written by those people (on ANY place)
        reviewdb.find({ userId: { $in: reviewerIds } }, (err, theirReviews) => {
          // all places added by those people
          recdb.find({ userId: { $in: reviewerIds } }, (err, theirPlaces) => {
            //count per person,
            const reviewCounts = {};
            (theirReviews || []).forEach((r) => {
              reviewCounts[r.userId] = (reviewCounts[r.userId] || 0) + 1;
            });

            const placeCounts = {};
            (theirPlaces || []).forEach((p) => {
              placeCounts[p.userId] = (placeCounts[p.userId] || 0) + 1;
            });

            //counts images
            const allImages = [];
            if (foundPlace.image) {
              allImages.push(foundPlace.image);
            }
            reviews.forEach((review) => {
              if (review.image) {
                allImages.push(review.image);
              }
            });

            // pick photo
            let randomImage = null;
            if (allImages.length > 0) {
              const randomIndex = Math.floor(Math.random() * allImages.length);
              randomImage = allImages[randomIndex];
            }

            res.render("place.njk", {
              place: foundPlace,
              reviews: reviews,
              reviewCounts: reviewCounts,
              placeCounts: placeCounts,
              randomImage: randomImage,
            });
          });
        });
      });
  });
});

//receiving reviews
app.post("/place/:id/review", upload.single("image"), (req, res) => {
  if (!req.session.loggedInUser) {
    return res.redirect("/login");
  }

  recdb.findOne({ _id: req.params.id }, (err, foundPlace) => {
    if (err || foundPlace == null) {
      return res.redirect("/");
    }

    let newReview = {
      placeId: foundPlace._id,
      placeName: foundPlace.name,
      rating: Number(req.body.rating),
      review: req.body.review,
      userId: req.session._id,
      username: req.session.loggedInUser,
      timestamp: Date.now(),
    };

    if (req.file) {
      newReview.image = "/uploads/user-uploads/" + req.file.filename;
    }

    reviewdb.insert(newReview, () => {
      updateAverage(foundPlace._id, () => {
        res.redirect("/place/" + foundPlace._id);
      });
    });
  });
});

//log in authentication

app.post("/authenticate", (req, res) => {
  let searchedUser = {
    username: req.body.username,
  };

  userdb.findOne(searchedUser, (err, foundUser) => {
    if (foundUser == null || err) {
      res.redirect("/login?username=not-found");
    } else {
      let checkPassword = bcrypt.compareSync(req.body.pass, foundUser.password);
      if (checkPassword) {
        // NEW: added sessions
        let session = req.session;
        session.loggedInUser = foundUser.username;
        session._id = foundUser._id;
        //
        res.redirect("/");
      } else {
        res.redirect("/login?password=invalid");
      }
    }
  });
});

app.listen(6005, () => {
  console.log(`http://localhost:6005`);
});
