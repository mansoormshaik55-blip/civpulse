(function () {
  const statusColors = {
    Pending: "#ff5d70",
    Assigned: "#ffad55",
    "In Progress": "#ffad55",
    Resolved: "#48d69a"
  };

  let activeStatus = "All";
  let markerById = {};
  let complaintMarkers = [];

  const map = L.map("publicMap", {
    zoomControl: false,
    attributionControl: true,
    minZoom: 10,
    maxZoom: 18
  }).setView([12.9716, 77.5946], 12);

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "&copy; OpenStreetMap contributors",
    subdomains: "abc"
  }).addTo(map);

  function iconForCategory(category) {
    const name = (category || "").toLowerCase();
    if (name.includes("traffic") || name.includes("road")) return "bi-cone-striped";
    if (name.includes("water")) return "bi-droplet-fill";
    if (name.includes("light") || name.includes("electric")) return "bi-lightning-charge-fill";
    return "bi-trash3-fill";
  }

  function markerColor(item) {
    if (item.priority === "High") return "#ff5d70";
    if (item.status === "Resolved") return "#48d69a";
    if (item.status === "Assigned" || item.status === "In Progress") return "#ffad55";
    return "#55b6ff";
  }

  function makeMarker(item) {
    const color = markerColor(item);
    const element = document.createElement("button");
    element.className = "clean-marker" + (item.priority === "High" ? " high" : "");
    element.style.setProperty("--marker-color", color);
    element.setAttribute("aria-label", item.code);
    element.innerHTML = `<span class="clean-marker-core"></span><span class="clean-marker-pulse"></span><span class="clean-marker-tooltip">${item.category} · ${item.status}</span>`;
    element.addEventListener("click", function (event) {
      event.stopPropagation();
      focusComplaint(item);
    });

    const marker = L.marker([item.lat, item.lng], {
      icon: L.divIcon({
        className: "clean-marker-wrapper",
        html: element.outerHTML,
        iconSize: [18, 18],
        iconAnchor: [9, 9]
      })
    }).addTo(map);

    marker.bindPopup(`
      <div class="clean-popup">
        <span class="popup-tag">${item.priority === "High" ? "High Priority" : item.status}</span>
        <h3>${item.code}</h3>
        <p><i class="bi bi-geo-alt"></i> ${item.ward}</p>
        <p><i class="bi bi-grid"></i> ${item.category}</p>
        <p><i class="bi bi-clock"></i> Reported at ${item.time}</p>
        <p><i class="bi bi-person-badge"></i> ${item.team}</p>
        <a href="${item.url}">Open incident details</a>
      </div>
    `);
    marker.on("click", function () {
      document.querySelectorAll(".incident-item").forEach(function (itemEl) {
        itemEl.classList.toggle("active", itemEl.dataset.id == item.id);
      });
    });
    markerById[item.id] = marker;
    complaintMarkers.push(marker);
  }

  function focusComplaint(item) {
    map.flyTo([item.lat, item.lng], 15, { duration: 1.2 });
    const marker = markerById[item.id];
    if (marker) marker.openPopup();
    document.querySelectorAll(".incident-item").forEach(function (itemEl) {
      itemEl.classList.toggle("active", itemEl.dataset.id == item.id);
    });
  }

  function renderFeed() {
    const feed = document.getElementById("incidentFeed");
    const visible = complaints.filter(function (item) {
      if (activeStatus === "All") return true;
      if (activeStatus === "Assigned") return item.status !== "Pending" && item.status !== "Resolved";
      return item.status === activeStatus;
    });

    feed.innerHTML = visible.map(function (item) {
      const dotStatus = item.status === "Resolved" ? "Resolved" : item.priority === "High" ? "High" : "Normal";
      return `
        <button class="incident-item" data-id="${item.id}">
          <span class="incident-icon ${item.status.replace(" ", "")}"><i class="bi ${iconForCategory(item.category)}"></i></span>
          <span class="incident-copy">
            <strong>${item.code} · ${item.category}</strong>
            <small>${item.ward}</small>
          </span>
          <span class="incident-meta">
            <i class="severity-dot ${dotStatus}"></i>
            <small>${item.time}</small>
          </span>
        </button>
      `;
    }).join("") || '<div style="padding:24px;text-align:center;color:#829bb2;font-size:10px">No incidents in this view</div>';

    feed.querySelectorAll(".incident-item").forEach(function (itemEl) {
      itemEl.addEventListener("click", function () {
        const item = complaints.find(function (entry) { return entry.id == itemEl.dataset.id; });
        if (item) focusComplaint(item);
      });
    });
  }

  complaints.forEach(makeMarker);
  renderFeed();

  document.querySelectorAll(".status-filters button").forEach(function (button) {
    button.addEventListener("click", function () {
      document.querySelectorAll(".status-filters button").forEach(function (el) { el.classList.remove("active"); });
      button.classList.add("active");
      activeStatus = button.dataset.status;
      renderFeed();
    });
  });

  document.querySelectorAll(".rail-button[data-view]").forEach(function (button) {
    button.addEventListener("click", function () {
      document.querySelectorAll(".rail-button[data-view]").forEach(function (el) { el.classList.remove("active"); });
      button.classList.add("active");
      const view = button.dataset.view;
      const analytics = document.getElementById("analyticsPanel");
      if (view === "analytics") {
        analytics.classList.remove("hidden-view");
        analytics.animate([{ opacity: 0, transform: "translateY(30px)" }, { opacity: 1, transform: "translateY(0)" }], { duration: 250 });
      } else {
        analytics.classList.add("hidden-view");
      }
      if (view === "incidents") document.getElementById("incidentPanel").classList.remove("collapsed");
      if (view === "map") map.invalidateSize();
      if (view === "reports") document.querySelector(".report-button").click();
    });
  });

  document.querySelectorAll(".range-tabs button").forEach(function (button) {
    button.addEventListener("click", function () {
      document.querySelectorAll(".range-tabs button").forEach(function (el) { el.classList.remove("active"); });
      button.classList.add("active");
    });
  });

  document.getElementById("collapseFeed").addEventListener("click", function () {
    document.getElementById("incidentPanel").classList.toggle("collapsed");
    document.querySelector(".map-tools").classList.toggle("shifted");
  });

  document.getElementById("citySearch").addEventListener("submit", async function (event) {
    event.preventDefault();
    const input = document.getElementById("locationSearch");
    const query = input.value.trim();
    if (!query) return;
    try {
      const response = await fetch("https://nominatim.openstreetmap.org/search?format=json&limit=1&q=" + encodeURIComponent(query));
      const results = await response.json();
      if (results.length) {
        map.flyTo([Number(results[0].lat), Number(results[0].lon)], 14, { duration: 1.2 });
      } else {
        input.placeholder = "Location not found";
        setTimeout(function () { input.placeholder = "Search Bengaluru location..."; }, 1600);
      }
    } catch (error) {
      input.placeholder = "Search unavailable";
    }
  });

  document.getElementById("locateButton").addEventListener("click", function () {
    map.locate({ setView: true, maxZoom: 15 });
  });

  document.getElementById("fullscreenButton").addEventListener("click", function () {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.();
    } else {
      document.exitFullscreen?.();
    }
  });

  document.getElementById("themeToggle").addEventListener("click", function () {
    document.body.classList.toggle("light-mode");
  });

  map.on("locationfound", function (event) {
    L.circleMarker(event.latlng, {
      radius: 8,
      color: "#55b6ff",
      fillColor: "#55b6ff",
      fillOpacity: .7
    }).addTo(map).bindPopup("Your location").openPopup();
  });

  function updateClock() {
    const now = new Date();
    document.getElementById("dateLabel").textContent =
      now.toLocaleDateString("en-IN", { weekday: "short", day: "2-digit", month: "short" }).toUpperCase();
    document.getElementById("timeLabel").textContent =
      now.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  }
  updateClock();
  setInterval(updateClock, 1000);

  const total = complaints.length;
  const resolved = complaints.filter(function (item) { return item.status === "Resolved"; }).length;
  const percent = total ? Math.round((resolved / total) * 100) : 0;
  document.getElementById("resolutionPercent").textContent = percent + "%";
  document.getElementById("resolutionRing").style.background =
    `radial-gradient(circle, #0b1c2b 58%, transparent 59%), conic-gradient(#48d69a 0 ${percent}%, rgba(85, 182, 255, .11) ${percent}% 100%)`;

  window.addEventListener("resize", function () { map.invalidateSize(); });
})();
