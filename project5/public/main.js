window.onload = () => {
  console.log("page has loaded");

  //submit form rating slider
  const ratingValue = document.querySelector("#rating-value");
  const ratingInput = document.querySelector("#rating");

  if (ratingInput && ratingValue) {
    ratingValue.textContent = ratingInput.value;
    ratingInput.addEventListener("input", (event) => {
      ratingValue.textContent = event.target.value;
    });
  }

  //map for #map
  const mapElement = document.querySelector("#map");
  if (mapElement) {
    //center downtown bk, zoom level 13
    const map = L.map("map").setView([40.6923, -73.9873], 16);

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "© OpenStreetMap contributors",
    }).addTo(map);

    //IMAITP marker on the map
    const homeIcon = L.icon({
      iconUrl: "https://tisch.nyu.edu/content/dam/tisch/itp/ITP_Logoblue.png",
      iconSize: [48, 48],
      iconAnchor: [24, 48],
      popupAnchor: [0, -48],
    });

    //Always visible, no matter what's in the database
    L.marker([40.6926, -73.9871], {
      icon: homeIcon,
      zIndexOffset: 1000,
    })
      .addTo(map)
      .bindPopup("<b>370 Jay St</b><br>IMA/ITP");

    //for User generated submission
    fetch("/get-data")
      .then((response) => response.json())
      .then((places) => {
        places.forEach((place) => {
          if (place.lat && place.lng) {
            L.marker([place.lat, place.lng])
              .addTo(map)
              .bindPopup(
                `<b>${place.name}</b><br>⭐ ${place.averageRating} / 5<br><a href="/place/${place._id}">See details →</a>`,
              );
          }
        });
      });
  }

  //for place name suggestions
  const placeInput = document.querySelector("#placeName");
  const suggestionList = document.querySelector("#suggestions");

  if (placeInput && suggestionList) {
    const addressInput = document.querySelector("#location");
    const latInput = document.querySelector("#lat");
    const lngInput = document.querySelector("#lng");
    const hint = document.querySelector("#place-hint");
    let typingTimer;

    placeInput.addEventListener("input", () => {
      latInput.value = "";
      lngInput.value = "";
      clearTimeout(typingTimer);

      const text = placeInput.value.trim();
      if (text.length < 3) {
        suggestionList.innerHTML = "";
        return;
      }
      typingTimer = setTimeout(() => searchPlaces(text), 400);
    });

    function searchPlaces(text) {
      const url =
        "https://photon.komoot.io/api/?limit=5&lang=en" +
        "&lat=40.6926&lon=-73.9871" +
        "&bbox=-74.26,40.49,-73.70,40.92" +
        "&q=" +
        encodeURIComponent(text);

      hint.textContent = "Searching...";

      fetch(url)
        .then((response) => {
          if (!response.ok) {
            throw new Error("Photon status" + response.status);
          }
          return response.json();
        })
        .then((data) => {
          console.log("photon results:", data.features);
          //ignore old results if user kept typing
          if (placeInput.value.trim() !== text) return;
          showSuggestions(data.features);
        })
        .catch((error) => {
          console.log("search failed:", error);
          suggestionList.innerHTML = "";
        });
    }
    // //address like "370 jay street, downtown brooklyn"
    function formatAddress(p) {
      const street = [p.housenumber, p.street].filter(Boolean).join(" ");
      const area = p.district || p.locality || p.city;
      return [street, area].filter(Boolean).join(", ");
    }

    function showSuggestions(features) {
      suggestionList.innerHTML = "";

      if (features.length === 0) {
        hint.textContent =
          "No matches nearby. Check the spelling or try another name.";
        return;
      }
      hint.textContent = "Pick the place from the list.";

      features.forEach((feature) => {
        const p = feature.properties;
        const [lng, lat] = feature.geometry.coordinates;
        const address = formatAddress(p);

        const item = document.createElement("li");
        const nameText = document.createElement("strong");
        nameText.textContent = p.name || address;
        const addressText = document.createElement("span");
        addressText.textContent = address;
        item.append(nameText, addressText);

        // picking a suggestion fills in the form
        item.addEventListener("click", () => {
          placeInput.value = p.name || placeInput.value;
          addressInput.value = address;
          latInput.value = lat;
          lngInput.value = lng;
          suggestionList.innerHTML = "";
          hint.textContent = "✓ Location saved.";
        });
        suggestionList.appendChild(item);
      });
    }

    //close list byb clicking anywhere else
    document.addEventListener("click", (event) => {
      if (!event.target.closest(".autocomplete")) {
        suggestionList.innerHTML = "";
      }
    });

    //no submission without picking suggestion
    placeInput.closest("form").addEventListener("submit", (event) => {
      if (!latInput.value || !lngInput.value) {
        event.preventDefault();
        hint.textContent =
          "Please pick the palce from the suggestions so it can go on the map!";
      }
    });
  }

  //end of place name suggestions
};
