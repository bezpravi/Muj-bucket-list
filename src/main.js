import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";
import "./styles.css";

const $ = (id) => document.getElementById(id);
const authScreen = $("auth-screen");
const appScreen = $("app-screen");
const authForm = $("auth-form");
const authMessage = $("auth-message");
const setupHint = $("setup-hint");
const dialog = $("place-dialog");
const profileDialog = $("profile-dialog");
const placeForm = $("place-form");
let supabase = null;
let currentUser = null;
let map = null;
let markerLayer = null;
let places = [];
let editingId = null;
let profilePlaceId = null;
let pendingMapPoint = null;
let authMode = "login";
let toastTimer;

const statusLabels = { planned: "Chci navštívit", visited: "Navštíveno" };
const priorityLabels = { 1: "UŽ ABYCH TAM BYL", 2: "KDYBY BYLO PO CESTĚ", 3: "KDYŽ BYLA NUDA" };
let countryLookupTimer = null;
let countryLookupController = null;
let mapSearchMarker = null;
let importedPhotoFiles = [];
let importedPhotoCredits = [];
let photoSearchController = null;
const categories = [
  "Tramvaje", "Lanovka", "Železniční trať", "Železniční vozidlo", "Metro",
  "Trolejbus", "Autobus", "Urbex", "Architektura", "Rozhledna",
  "Příroda", "Gastronomie", "Ostatní"
];
const categoryColors = {
  Tramvaje: "#3979b8", Lanovka: "#8a69b7", "Železniční trať": "#c18b35",
  "Železniční vozidlo": "#d97757", Metro: "#4267a8", Trolejbus: "#39866a",
  Autobus: "#4c8b91", Urbex: "#64748b", Architektura: "#a16b50",
  Rozhledna: "#c05c8a", Příroda: "#39866a", Gastronomie: "#c18b35", Ostatní: "#78818c"
};

function showToast(message) {
  const toast = $("toast");
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("visible"), 2800);
}

function setAuthMode(mode) {
  authMode = mode;
  $("auth-submit").textContent = mode === "login" ? "Přihlásit se" : "Vytvořit účet";
  $("auth-switch-label").textContent = mode === "login" ? "Ještě nemáš účet?" : "Už máš účet?";
  $("auth-switch").textContent = mode === "login" ? "Vytvořit účet" : "Přihlásit se";
  $("auth-password").autocomplete = mode === "login" ? "current-password" : "new-password";
  authMessage.textContent = "";
}

$("auth-switch").addEventListener("click", () => setAuthMode(authMode === "login" ? "signup" : "login"));

function showAuth(message = "") {
  authScreen.classList.remove("hidden");
  appScreen.classList.add("hidden");
  authMessage.textContent = message;
  setupHint.classList.toggle("hidden", Boolean(supabase));
}

function showApp(user) {
  currentUser = user;
  authScreen.classList.add("hidden");
  appScreen.classList.remove("hidden");
  $("user-email").textContent = user.email || "";
  if (!map) initializeMap();
  setTimeout(() => map.invalidateSize(), 80);
  loadPlaces();
}

function initializeMap() {
  populateCountryOptions();
  populateCategoryOptions();
  map = L.map("map", { zoomControl: true, doubleClickZoom: true }).setView([49.8, 15.5], 7);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>'
  }).addTo(map);
  markerLayer = L.layerGroup().addTo(map);
  // Pravé tlačítko na desktopu otevře formulář s polohou kliknutí.
  map.on("contextmenu", (event) => {
    if (window.matchMedia("(min-width: 761px)").matches) openPlaceDialog(null, event.latlng);
  });
}

function populateCategoryOptions() {
  const formSelect = $("place-category");
  const filterSelect = $("category-filter");
  formSelect.innerHTML = categories.map((category) => `<option value="${escapeHtml(category)}">${escapeHtml(category)}</option>`).join("");
  filterSelect.innerHTML = '<option value="">Všechny kategorie</option>' + categories.map((category) => `<option value="${escapeHtml(category)}">${escapeHtml(category)}</option>`).join("");
}

function populateCountryOptions() {
  const select = $("place-country");
  if (select.options.length > 1) return;
  const codes = `AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW`.split(" ");
  const names = new Intl.DisplayNames(["cs"], { type: "region" });
  const countries = codes.map((code) => ({ code, name: names.of(code) })).sort((a, b) => a.name.localeCompare(b.name, "cs"));
  for (const country of countries) {
    const option = document.createElement("option");
    option.value = country.name;
    option.textContent = country.name;
    select.appendChild(option);
  }
}

function markerIcon(place) {
  const color = categoryColors[place.category] || categoryColors.Ostatní;
  const statusClass = place.visit_status || "planned";
  return L.divIcon({
    className: "",
    html: `<span class="map-pin ${statusClass}" style="--pin-color:${color}"></span>`,
    iconSize: [22, 22],
    iconAnchor: [11, 11]
  });
}

function renderMap() {
  if (!map || !markerLayer) return;
  markerLayer.clearLayers();
  visiblePlaces().forEach((place) => {
    const marker = L.marker([place.latitude, place.longitude], { icon: markerIcon(place) });
    marker.bindTooltip(escapeHtml(place.name), { direction: "top", offset: [0, -10] });
    marker.on("click", () => openPlaceProfile(place));
    marker.addTo(markerLayer);
  });
}

function visiblePlaces() {
  const query = $("search-input").value.trim().toLocaleLowerCase("cs");
  const category = $("category-filter").value;
  const status = $("status-filter").value;
  const country = $("country-filter").value;
  const priority = $("priority-filter").value;
  return places.filter((p) => {
    const haystack = [p.name, p.country, p.locality, p.notes].filter(Boolean).join(" ").toLocaleLowerCase("cs");
    return (!query || haystack.includes(query)) && (!category || p.category === category) && (!status || p.visit_status === status) && (!country || p.country === country) && (!priority || Number(p.priority ?? 2) === Number(priority));
  });
}

function renderPlaces() {
  populateCountryFilter();
  const filtered = visiblePlaces();
  $("place-count").textContent = String(places.length);
  const list = $("place-list");
  if (!filtered.length) {
    list.innerHTML = `<div class="empty-state"><span>⌖</span><strong>${places.length ? "Nic jsme nenašli" : "Zatím tu nic není"}</strong><p>${places.length ? "Zkus upravit hledání nebo filtry." : "Přidej první místo tlačítkem výše."}</p></div>`;
    renderMap();
    return;
  }
  list.innerHTML = filtered.map((p) => `
    <button class="place-card" type="button" data-place-id="${p.id}">
      <span class="category-mark" style="--category-color:${categoryColors[p.category] || categoryColors.Ostatní}"></span>
      <span class="place-card-body">
        <strong>${escapeHtml(p.name)}</strong>
        <span>${escapeHtml([p.locality, p.country].filter(Boolean).join(", ") || p.category || "Bez lokality")}</span>
        <small>${statusLabels[p.visit_status] || statusLabels.planned} · ${escapeHtml(p.category || "Ostatní")} · ${priorityLabels[p.priority ?? 2]}</small>
      </span>
      <span class="card-chevron">›</span>
    </button>`).join("");
  list.querySelectorAll("[data-place-id]").forEach((button) => {
    button.addEventListener("click", () => {
      const place = places.find((p) => p.id === button.dataset.placeId);
      if (place) {
        map.setView([place.latitude, place.longitude], Math.max(map.getZoom(), 12));
        openPlaceProfile(place);
      }
    });
  });
  renderMap();
}

function populateCountryFilter() {
  const select = $("country-filter");
  const selected = select.value;
  const countries = [...new Set(places.map((place) => place.country).filter(Boolean))].sort((a, b) => a.localeCompare(b, "cs"));
  select.innerHTML = '<option value="">Všechny země</option>' + countries.map((country) => `<option value="${escapeHtml(country)}">${escapeHtml(country)}</option>`).join("");
  if (countries.includes(selected)) select.value = selected;
}

async function openPlaceProfile(place) {
  profilePlaceId = place.id;
  $("profile-title").textContent = place.name;
  const status = statusLabels[place.visit_status] || statusLabels.planned;
  const category = place.category || "Ostatní";
  const priority = Number(place.priority ?? 2);
  const location = [place.locality, place.country].filter(Boolean).join(", ");
  const source = place.source_url ? `<p class="profile-row"><strong>Odkaz</strong><a href="${escapeHtml(place.source_url)}" target="_blank" rel="noreferrer">Otevřít zdroj</a></p>` : "";
  const notes = place.notes ? `<section class="profile-section"><h3>Poznámky</h3><p>${escapeHtml(place.notes).replace(/\n/g, "<br>")}</p></section>` : "";
  $("profile-body").innerHTML = `
    <div class="profile-meta"><span class="profile-chip">${escapeHtml(category)}</span><span class="profile-chip status-${escapeHtml(place.visit_status || "planned")}">${escapeHtml(status)}</span><span class="profile-chip priority-chip">${escapeHtml(priorityLabels[priority] || priorityLabels[2])}</span></div>
    ${location ? `<p class="profile-location">${escapeHtml(location)}</p>` : ""}
    <div id="profile-photos" class="profile-photos"><p class="field-hint">Načítám fotografie…</p></div>
    ${place.photo_credits?.length ? `<section class="profile-section photo-credits"><h3>Autoři a licence fotografií</h3><ul>${place.photo_credits.map((credit) => `<li>${escapeHtml(credit)}</li>`).join("")}</ul></section>` : ""}
    ${notes}
    ${source}
    <p class="profile-coordinates">${Number(place.latitude).toFixed(5)}, ${Number(place.longitude).toFixed(5)}</p>`;
  profileDialog.showModal();
  const { data, error } = await supabase.storage.from("place-photos").list(`${currentUser.id}/${place.id}`, { limit: 100 });
  const files = error ? [] : (data || []).filter((file) => file.name && !file.name.startsWith("."));
  if (!files.length) {
    $("profile-photos").innerHTML = '<p class="profile-no-photos">Zatím zde nejsou žádné fotografie.</p>';
  } else {
    const paths = files.map((file) => `${currentUser.id}/${place.id}/${file.name}`);
    const { data: signed } = await supabase.storage.from("place-photos").createSignedUrls(paths, 3600);
    $("profile-photos").innerHTML = (signed || []).map((item) => item.signedUrl ? `<a href="${escapeHtml(item.signedUrl)}" target="_blank" rel="noreferrer"><img src="${escapeHtml(item.signedUrl)}" alt="Fotografie – ${escapeHtml(place.name)}" /></a>` : "").join("") || '<p class="profile-no-photos">Fotografie se nepodařilo načíst.</p>';
  }
}

$("close-profile").addEventListener("click", () => profileDialog.close());
$("profile-close-button").addEventListener("click", () => profileDialog.close());
profileDialog.addEventListener("click", (event) => { if (event.target === profileDialog) profileDialog.close(); });
$("profile-edit-button").addEventListener("click", () => {
  const place = places.find((item) => item.id === profilePlaceId);
  profileDialog.close();
  if (place) openPlaceDialog(place);
});

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}

async function openPlaceDialog(place = null, latlng = null) {
  editingId = place?.id || null;
  pendingMapPoint = latlng;
  placeForm.reset();
  $("dialog-title").textContent = place ? "Upravit místo" : "Přidat místo";
  $("place-name").value = place?.name || latlng?.name || "";
  $("place-country").value = place?.country || latlng?.country || "";
  $("place-locality").value = place?.locality || latlng?.locality || "";
  $("place-category").value = place?.category || "Ostatní";
  $("place-status").value = place?.visit_status || "planned";
  $("place-priority").value = String(place?.priority ?? 2);
  $("place-map-link").value = "";
  $("map-link-status").textContent = "Podporované jsou odkazy z Google Maps, Mapy.com, OpenStreetMap, Bing Maps a dalších mapových služeb.";
  $("place-lat").value = place?.latitude ?? latlng?.lat ?? "";
  $("place-lng").value = place?.longitude ?? latlng?.lng ?? "";
  $("place-url").value = place?.source_url || "";
  $("place-notes").value = place?.notes || "";
  $("photo-files").value = "";
  importedPhotoFiles = [];
  importedPhotoCredits = [];
  $("photo-preview").innerHTML = "";
  $("existing-photos").innerHTML = "";
  $("wikimedia-results").innerHTML = "";
  $("photo-search-status").textContent = "";
  $("country-status").textContent = "";
  $("delete-place-button").classList.toggle("hidden", !place);
  $("place-message").textContent = "";
  dialog.showModal();
  if (place) await loadPlacePhotos(place.id);
  if (latlng && !place?.country) lookupCountry(latlng.lat, latlng.lng);
  $("place-name").focus();
}

function localizedCountryName(code) {
  try { return new Intl.DisplayNames(["cs"], { type: "region" }).of(code.toUpperCase()); }
  catch { return ""; }
}

async function lookupCountry(latitude, longitude) {
  clearTimeout(countryLookupTimer);
  if (countryLookupController) countryLookupController.abort();
  countryLookupTimer = setTimeout(async () => {
    countryLookupController = new AbortController();
    const countrySelect = $("place-country");
    if (countrySelect.value) return;
    $("country-status").textContent = "Zjišťuji zemi podle polohy…";
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(latitude)}&lon=${encodeURIComponent(longitude)}&zoom=3&addressdetails=1`;
      const response = await fetch(url, { signal: countryLookupController.signal, headers: { Accept: "application/json" } });
      if (!response.ok) throw new Error("Reverse geocoding failed");
      const result = await response.json();
      const name = result.address?.country_code ? localizedCountryName(result.address.country_code) : "";
      if (name && !countrySelect.value) {
        if (![...countrySelect.options].some((option) => option.value === name)) {
          const option = document.createElement("option"); option.value = name; option.textContent = name; countrySelect.append(option);
        }
        countrySelect.value = name;
        $("country-status").textContent = "Země doplněna automaticky. Můžeš ji změnit.";
      } else $("country-status").textContent = "Zemi se nepodařilo určit. Vyber ji ručně.";
    } catch (error) {
      if (error.name !== "AbortError") $("country-status").textContent = "Automatické určení země se nezdařilo. Vyber ji ručně.";
    }
  }, 500);
}

async function loadPlacePhotos(placeId) {
  const { data, error } = await supabase.storage.from("place-photos").list(`${currentUser.id}/${placeId}`, { limit: 100 });
  if (error) return;
  const files = (data || []).filter((file) => file.name && !file.name.startsWith("."));
  if (!files.length) return;
  const paths = files.map((file) => `${currentUser.id}/${placeId}/${file.name}`);
  const { data: signed } = await supabase.storage.from("place-photos").createSignedUrls(paths, 3600);
  $("existing-photos").innerHTML = (signed || []).map((item) => item.signedUrl ? `<a href="${escapeHtml(item.signedUrl)}" target="_blank" rel="noreferrer"><img src="${escapeHtml(item.signedUrl)}" alt="Fotografie místa" /></a>` : "").join("");
}

function previewSelectedPhotos() {
  const own = [...$("photo-files").files].map((file) => `<span class="photo-thumb"><img src="${URL.createObjectURL(file)}" alt="Náhled fotografie" /></span>`).join("");
  const imported = importedPhotoFiles.map((file) => `<span class="photo-thumb"><img src="${URL.createObjectURL(file)}" alt="Vybraná fotografie z Wikimedia Commons" /></span>`).join("");
  $("photo-preview").innerHTML = own + imported;
}

async function uploadPlacePhotos(placeId, files) {
  for (const file of files) {
    if (!file.type.startsWith("image/")) throw new Error(`Soubor ${file.name} není obrázek.`);
    if (file.size > 10 * 1024 * 1024) throw new Error(`Fotografie ${file.name} je větší než 10 MB.`);
    const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
    const path = `${currentUser.id}/${placeId}/${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage.from("place-photos").upload(path, file, { contentType: file.type, upsert: false });
    if (error) throw error;
  }
}

function closeDialog() {
  dialog.close();
  editingId = null;
  pendingMapPoint = null;
}

$("add-place-button").addEventListener("click", () => openPlaceDialog());
$("close-dialog").addEventListener("click", closeDialog);
$("cancel-dialog").addEventListener("click", closeDialog);
dialog.addEventListener("click", (event) => {
  if (event.target === dialog) closeDialog();
});

function getPlacePayload() {
  const latitude = Number($("place-lat").value);
  const longitude = Number($("place-lng").value);
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) throw new Error("Zeměpisná šířka musí být v rozsahu −90 až 90.");
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) throw new Error("Zeměpisná délka musí být v rozsahu −180 až 180.");
  const status = $("place-status").value;
  return {
    user_id: currentUser.id,
    name: $("place-name").value.trim(),
    country: $("place-country").value.trim() || null,
    locality: $("place-locality").value.trim() || null,
    category: $("place-category").value,
    visit_status: status,
    priority: Number($("place-priority").value),
    latitude, longitude,
    source_url: $("place-url").value.trim() || null,
    notes: $("place-notes").value.trim() || null
  };
}

function validCoordinates(lat, lng) {
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

function coordinatesFromMapUrl(raw) {
  let url;
  try { url = new URL(raw.trim()); } catch { throw new Error("Vlož platný odkaz na mapu."); }
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  const candidates = [
    url.searchParams.get("query"), url.searchParams.get("q"), url.searchParams.get("destination"),
    url.searchParams.get("center"), url.searchParams.get("ll"), url.searchParams.get("where"),
    url.searchParams.get("sll"), url.searchParams.get("mlat") && `${url.searchParams.get("mlat")},${url.searchParams.get("mlon")}`,
    url.searchParams.get("lat") && `${url.searchParams.get("lat")},${url.searchParams.get("lon") || url.searchParams.get("lng")}`,
    url.searchParams.get("cp")?.replace("~", ","), url.searchParams.get("pt")
  ].filter(Boolean);
  const patterns = [
    /@(-?\d{1,2}(?:\.\d+)?),\s*(-?\d{1,3}(?:\.\d+)?)/,
    /!3d(-?\d{1,2}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/,
    /#map=\d+(?:\.\d+)?\/(-?\d{1,2}(?:\.\d+)?)\/(-?\d{1,3}(?:\.\d+)?)/,
    /(?:[?&](?:mlat|lat)=)(-?\d{1,2}(?:\.\d+)?)[^#&]*(?:[&](?:mlon|lon|lng)=)(-?\d{1,3}(?:\.\d+)?)/i,
    /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/
  ];
  const haystack = [url.href, ...candidates].join(" ");
  for (const pattern of patterns) {
    const match = haystack.match(pattern);
    if (match) {
      let lat = Number(match[1]), lng = Number(match[2]);
      // Mapy.com/Mapy.cz používají x=longitude, y=latitude; Yandex pt/ll bývá longitude,latitude.
      if ((host.endsWith("mapy.com") || host.endsWith("mapy.cz")) && url.searchParams.has("x") && url.searchParams.has("y")) {
        lat = Number(url.searchParams.get("y")); lng = Number(url.searchParams.get("x"));
      } else if (host.includes("yandex.") && (url.searchParams.has("ll") || url.searchParams.has("pt"))) {
        const pair = (url.searchParams.get("ll") || url.searchParams.get("pt")).split(/[~,]/).map(Number);
        if (pair.length >= 2) { lng = pair[0]; lat = pair[1]; }
      }
      if (validCoordinates(lat, lng)) return { lat, lng };
    }
  }
  if ((host.endsWith("mapy.com") || host.endsWith("mapy.cz")) && url.searchParams.has("x") && url.searchParams.has("y")) {
    const lat = Number(url.searchParams.get("y")), lng = Number(url.searchParams.get("x"));
    if (validCoordinates(lat, lng)) return { lat, lng };
  }
  // Některé služby vkládají souřadnice do cesty ve formátu /lat,lon nebo /lat/lon.
  const pathMatch = url.pathname.match(/(?:^|\/)(-?\d{1,2}\.\d+)[,/ ](-?\d{1,3}\.\d+)(?:\/|$)/);
  if (pathMatch && validCoordinates(Number(pathMatch[1]), Number(pathMatch[2]))) {
    return { lat: Number(pathMatch[1]), lng: Number(pathMatch[2]) };
  }
  if (["maps.app.goo.gl", "goo.gl"].includes(host)) {
    throw new Error("Zkrácený odkaz neobsahuje souřadnice přímo. Otevři ho v mapové aplikaci a zkopíruj úplnou adresu místa.");
  }
  throw new Error("V odkazu se nepodařilo najít souřadnice. Zkus zkopírovat úplnou adresu konkrétního místa z mapy.");
}

$("extract-coordinates").addEventListener("click", () => {
  const status = $("map-link-status");
  try {
    const { lat, lng } = coordinatesFromMapUrl($("place-map-link").value);
    $("place-lat").value = lat;
    $("place-lng").value = lng;
    status.textContent = `Souřadnice načteny: ${lat.toFixed(6)}, ${lng.toFixed(6)}. Ostatní údaje doplň ručně.`;
    status.style.color = "#28704c";
    lookupCountry(lat, lng);
  } catch (error) {
    status.textContent = error.message;
    status.style.color = "#b4533c";
  }
});

// Vyhledávání míst přes veřejný geokódovací index OpenStreetMap (Nominatim).
async function searchMapPlaces() {
  const query = $("map-search-input").value.trim();
  const resultsBox = $("map-search-results");
  if (query.length < 2) { resultsBox.innerHTML = '<p class="map-search-message">Zadej alespoň dva znaky.</p>'; resultsBox.classList.remove("hidden"); return; }
  resultsBox.classList.remove("hidden");
  resultsBox.innerHTML = '<p class="map-search-message">Vyhledávám…</p>';
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=6&q=${encodeURIComponent(query)}`;
    const response = await fetch(url, { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error("Vyhledávání míst teď není dostupné.");
    const results = await response.json();
    if (!results.length) { resultsBox.innerHTML = '<p class="map-search-message">Nic jsem nenašla. Zkus jiný název.</p>'; return; }
    resultsBox.innerHTML = results.map((item, index) => `<button type="button" class="map-search-result" data-result-index="${index}"><strong>${escapeHtml(item.name || item.display_name.split(",")[0])}</strong><span>${escapeHtml(item.display_name)}</span></button>`).join("");
    resultsBox.querySelectorAll("[data-result-index]").forEach((button) => button.addEventListener("click", () => {
      const item = results[Number(button.dataset.resultIndex)];
      const lat = Number(item.lat), lng = Number(item.lon);
      if (!validCoordinates(lat, lng)) return;
      map.setView([lat, lng], 15);
      if (mapSearchMarker) map.removeLayer(mapSearchMarker);
      mapSearchMarker = L.circleMarker([lat, lng], { radius: 8, color: "#ffffff", weight: 3, fillColor: "#27634d", fillOpacity: 1 }).addTo(map).bindPopup(`<strong>${escapeHtml(item.name || item.display_name.split(",")[0])}</strong><br><button type="button" class="popup-add-place">Přidat do mého bucket listu</button>`).openPopup();
      mapSearchMarker.on("popupopen", () => {
        const addButton = document.querySelector(".popup-add-place");
        if (addButton) addButton.addEventListener("click", () => {
          const address = item.address || {};
          const locality = address.city || address.town || address.village || address.municipality || address.county || "";
          const countryName = address.country_code ? localizedCountryName(address.country_code) : (address.country || "");
          openPlaceDialog(null, { lat, lng, name: item.name || item.display_name.split(",")[0], locality, country: countryName });
          map.closePopup();
        }, { once: true });
      });
      resultsBox.classList.add("hidden");
    }));
  } catch (error) {
    resultsBox.innerHTML = `<p class="map-search-message">${escapeHtml(error.message || "Vyhledávání se nezdařilo.")}</p>`;
  }
}

$("map-search-submit").addEventListener("click", searchMapPlaces);
$("map-search-input").addEventListener("keydown", (event) => { if (event.key === "Enter") { event.preventDefault(); searchMapPlaces(); } });
$("search-place-button").addEventListener("click", () => {
  $("map-search-panel").classList.toggle("search-panel-open");
  if ($("map-search-panel").classList.contains("search-panel-open")) $("map-search-input").focus();
});

async function searchWikimediaPhotos() {
  const query = [$("place-name").value.trim(), $("place-locality").value.trim(), $("place-country").value.trim()].filter(Boolean).join(" ");
  const resultsBox = $("wikimedia-results");
  if (!$("place-name").value.trim()) { $("photo-search-status").textContent = "Nejdřív vyplň název místa."; return; }
  if (photoSearchController) photoSearchController.abort();
  photoSearchController = new AbortController();
  $("photo-search-status").textContent = "Hledám fotografie na Wikimedia Commons…";
  resultsBox.innerHTML = "";
  try {
    const params = new URLSearchParams({ action: "query", generator: "search", gsrsearch: `filetype:bitmap ${query}`, gsrnamespace: "6", gsrlimit: "12", prop: "imageinfo", iiprop: "url|extmetadata", iiurlwidth: "420", format: "json", origin: "*" });
    const response = await fetch(`https://commons.wikimedia.org/w/api.php?${params}`, { signal: photoSearchController.signal });
    if (!response.ok) throw new Error("Vyhledávání fotografií není dostupné.");
    const data = await response.json();
    const pages = Object.values(data.query?.pages || {}).filter((page) => page.imageinfo?.[0]?.thumburl);
    if (!pages.length) { $("photo-search-status").textContent = "Nenašla jsem žádné vhodné fotografie."; return; }
    resultsBox.innerHTML = pages.map((page, index) => {
      const info = page.imageinfo[0], meta = info.extmetadata || {};
      const artist = (meta.Artist?.value || "Autor neuveden").replace(/<[^>]*>/g, "").slice(0, 180);
      const license = (meta.LicenseShortName?.value || "Licence neuvedena").replace(/<[^>]*>/g, "").slice(0, 80);
      return `<article class="wikimedia-card"><img src="${escapeHtml(info.thumburl)}" alt="${escapeHtml(page.title)}" loading="lazy"><div><strong>${escapeHtml(page.title.replace(/^File:/, ""))}</strong><small>${escapeHtml(artist)} · ${escapeHtml(license)}</small><button type="button" class="secondary" data-wikimedia-index="${index}">Vybrat fotografii</button></div></article>`;
    }).join("");
    resultsBox.querySelectorAll("[data-wikimedia-index]").forEach((button) => button.addEventListener("click", async () => {
      const page = pages[Number(button.dataset.wikimediaIndex)];
      const info = page.imageinfo[0], meta = info.extmetadata || {};
      button.disabled = true; button.textContent = "Načítám…";
      try {
        const imageResponse = await fetch(info.thumburl);
        if (!imageResponse.ok) throw new Error("Fotografii se nepodařilo stáhnout.");
        const blob = await imageResponse.blob();
        const ext = (blob.type.split("/")[1] || "jpg").replace("jpeg", "jpg");
        const file = new File([blob], `wikimedia-${crypto.randomUUID()}.${ext}`, { type: blob.type || "image/jpeg" });
        importedPhotoFiles.push(file);
        const artist = (meta.Artist?.value || "Autor neuveden").replace(/<[^>]*>/g, "").trim();
        const license = (meta.LicenseShortName?.value || "Licence neuvedena").replace(/<[^>]*>/g, "").trim();
        const pageUrl = info.descriptionurl || info.url;
        importedPhotoCredits.push(`${page.title.replace(/^File:/, "")}. Autor: ${artist}. Licence: ${license}. Zdroj: ${pageUrl}`);
        $("photo-preview").insertAdjacentHTML("beforeend", `<span class="photo-thumb" title="${escapeHtml(page.title)}"><img src="${escapeHtml(info.thumburl)}" alt="Vybraná fotografie" /></span>`);
        $("photo-search-status").textContent = `Vybráno fotografií z Wikimedia Commons: ${importedPhotoFiles.length}.`;
        button.textContent = "Vybráno";
      } catch (error) { button.disabled = false; button.textContent = "Zkusit znovu"; $("photo-search-status").textContent = error.message; }
    }));
    $("photo-search-status").textContent = `Nalezeno ${pages.length} fotografií. Vyber ty, které chceš přidat.`;
  } catch (error) {
    if (error.name !== "AbortError") $("photo-search-status").textContent = error.message || "Vyhledávání fotografií se nezdařilo.";
  }
}
$("search-wikimedia-photos").addEventListener("click", searchWikimediaPhotos);

placeForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!supabase || !currentUser) return;
  const saveButton = $("save-place-button");
  saveButton.disabled = true;
  $("place-message").textContent = "";
  try {
    const payload = getPlacePayload();
    const wasEditing = Boolean(editingId);
    let placeId = editingId;
    if (editingId) {
      const { error } = await supabase.from("places").update(payload).eq("id", editingId).eq("user_id", currentUser.id);
      if (error) throw error;
    } else {
      const { data, error } = await supabase.from("places").insert(payload).select("id").single();
      if (error) throw error;
      placeId = data.id;
      editingId = placeId;
    }
    const selectedPhotos = [...$("photo-files").files];
    if (selectedPhotos.length) await uploadPlacePhotos(placeId, selectedPhotos);
    if (importedPhotoFiles.length) {
      await uploadPlacePhotos(placeId, importedPhotoFiles);
      const existingCredits = places.find((item) => item.id === placeId)?.photo_credits || [];
      const { error: creditError } = await supabase.from("places").update({ photo_credits: [...existingCredits, ...importedPhotoCredits] }).eq("id", placeId).eq("user_id", currentUser.id);
      if (creditError) throw new Error(`Fotografie se uložily, ale nepodařilo se uložit jejich licence: ${creditError.message}`);
    }
    closeDialog();
    await loadPlaces();
    showToast(wasEditing ? "Místo bylo upraveno." : "Místo bylo přidáno.");
  } catch (error) {
    $("place-message").textContent = error.message || "Místo se nepodařilo uložit.";
  } finally {
    saveButton.disabled = false;
  }
});

$("place-lat").addEventListener("change", () => {
  const lat = Number($("place-lat").value), lng = Number($("place-lng").value);
  if (Number.isFinite(lat) && Number.isFinite(lng)) lookupCountry(lat, lng);
});
$("place-lng").addEventListener("change", () => {
  const lat = Number($("place-lat").value), lng = Number($("place-lng").value);
  if (Number.isFinite(lat) && Number.isFinite(lng)) lookupCountry(lat, lng);
});
$("photo-files").addEventListener("change", previewSelectedPhotos);

$("delete-place-button").addEventListener("click", async () => {
  if (!editingId || !confirm("Opravdu chceš toto místo smazat?")) return;
  const { error } = await supabase.from("places").delete().eq("id", editingId).eq("user_id", currentUser.id);
  if (error) {
    $("place-message").textContent = error.message;
    return;
  }
  closeDialog();
  await loadPlaces();
  showToast("Místo bylo smazáno.");
});

async function loadPlaces() {
  const { data, error } = await supabase.from("places").select("*").order("created_at", { ascending: false });
  if (error) {
    showToast("Nepodařilo se načíst místa: " + error.message);
    return;
  }
  places = data || [];
  renderPlaces();
}

$("search-input").addEventListener("input", renderPlaces);
$("category-filter").addEventListener("change", renderPlaces);
$("status-filter").addEventListener("change", renderPlaces);
$("country-filter").addEventListener("change", renderPlaces);
$("priority-filter").addEventListener("change", renderPlaces);

authForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!supabase) {
    authMessage.textContent = "Nejdříve nastav Supabase podle návodu v README a restartuj vývojový server.";
    return;
  }
  const email = $("auth-email").value.trim();
  const password = $("auth-password").value;
  $("auth-submit").disabled = true;
  authMessage.textContent = authMode === "login" ? "Přihlašuji…" : "Vytvářím účet…";
  try {
    const result = authMode === "login"
      ? await supabase.auth.signInWithPassword({ email, password })
      : await supabase.auth.signUp({ email, password });
    if (result.error) throw result.error;
    if (authMode === "signup" && !result.data.session) {
      authMessage.textContent = "Účet byl vytvořen. Potvrď registraci odkazem v e-mailu a potom se přihlas.";
    } else if (result.data.user) {
      showApp(result.data.user);
    }
  } catch (error) {
    authMessage.textContent = error.message || "Přihlášení se nezdařilo.";
  } finally {
    $("auth-submit").disabled = false;
  }
});

$("logout-button").addEventListener("click", async () => {
  await supabase.auth.signOut();
  currentUser = null;
  places = [];
  showAuth();
});

async function start() {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    showAuth();
    return;
  }
  supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  const { data: { session } } = await supabase.auth.getSession();
  if (session?.user) showApp(session.user);
  else showAuth();
  supabase.auth.onAuthStateChange((_event, session) => {
    if (session?.user) showApp(session.user);
    else if (currentUser) {
      currentUser = null;
      places = [];
      showAuth();
    }
  });
}

start();
