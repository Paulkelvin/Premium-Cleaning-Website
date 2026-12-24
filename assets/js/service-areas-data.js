window.SERVICE_AREAS = [
  {
    name: "Charles County",
    cities: [
      "Waldorf, MD",
      "White Plains, MD",
      "La Plata, MD",
      "Hughesville, MD",
      "Newburg, MD",
      "Port Tobacco, MD"
    ],
    aliases: [
      "charles county",
      "charles co",
      "waldorf",
      "white plains",
      "la plata",
      "laplata",
      "hughesville",
      "newburg",
      "port tobacco"
    ],
    zips: ["20601", "20602", "20603", "20637", "20646", "20664", "20677", "20695"],
    zipPrefixes: ["20601", "20602", "20603", "20637", "20646", "20664", "20677", "20695"],
    tier: "primary",
    travelFee: 0
  },
  {
    name: "St. Mary's County",
    cities: [
      "Mechanicsville, MD",
      "Charlotte Hall, MD",
      "Leonardtown, MD",
      "Hollywood, MD",
      "California, MD",
      "Lexington Park, MD",
      "Avenue, MD"
    ],
    aliases: [
      "st marys county",
      "st. mary's county",
      "st mary's",
      "mechanicsville",
      "charlotte hall",
      "leonardtown",
      "hollywood",
      "lexington park",
      "california md",
      "avenue md"
    ],
    zips: ["20609", "20619", "20622", "20636", "20650", "20653", "20659"],
    zipPrefixes: ["20609", "20619", "20622", "20636", "20650", "20653", "20659"],
    tier: "primary",
    travelFee: 0
  },
  {
    name: "Calvert County",
    cities: [
      "Dunkirk, MD",
      "Huntingtown, MD",
      "Prince Frederick, MD",
      "Chesapeake Beach, MD",
      "North Beach, MD",
      "Solomons, MD",
      "Lusby, MD"
    ],
    aliases: [
      "calvert county",
      "calvert co",
      "dunkirk",
      "huntingtown",
      "prince frederick",
      "chesapeake beach",
      "north beach",
      "solomons",
      "lusby"
    ],
    zips: ["20639", "20657", "20678", "20688", "20714", "20732", "20754"],
    zipPrefixes: ["20639", "20657", "20678", "20688", "20714", "20732", "20754"],
    tier: "primary",
    travelFee: 0
  },
  {
    name: "Prince George's County",
    cities: [
      "Bowie, MD",
      "Upper Marlboro, MD",
      "Brandywine, MD",
      "Aquasco, MD",
      "Mitchellville, MD",
      "Woodmore, MD",
      "Glenn Dale, MD"
    ],
    aliases: [
      "prince georges county",
      "prince george's county",
      "pg county",
      "bowie",
      "upper marlboro",
      "brandywine",
      "aquasco",
      "mitchellville",
      "woodmore",
      "glenn dale"
    ],
    zips: ["20608", "20613", "20715", "20716", "20720", "20721", "20769", "20772", "20774"],
    zipPrefixes: ["20608", "20613", "20715", "20716", "20720", "20721", "20769", "20772", "20774"],
    tier: "primary",
    travelFee: 0
  },
  {
    name: "Anne Arundel County",
    cities: [
      "Annapolis, MD",
      "Edgewater, MD",
      "Lothian, MD",
      "Deale, MD",
      "Davidsonville, MD",
      "Crofton, MD",
      "Odenton, MD"
    ],
    aliases: [
      "anne arundel county",
      "anne arundel co",
      "anne arundel",
      "southern anne arundel county",
      "annapolis",
      "edgewater",
      "lothian",
      "deale",
      "davidsonville",
      "crofton",
      "odenton",
      "severna park",
      "gambrills",
      "pasadena",
      "glen burnie"
    ],
    zips: ["20711", "20733", "20751", "20758", "20764", "20778", "20779", "21035", "21037", "21054", "21060", "21061", "21108", "21113", "21114", "21122", "21144", "21146", "21401", "21403", "21409"],
    zipPrefixes: ["21401", "21403", "21409", "21035", "21037", "21113", "21114", "20711", "20751"],
    tier: "extended",
    travelFee: 20
  },
  {
    name: "Washington, DC",
    cities: [
      "Capitol Hill, DC",
      "Navy Yard, DC",
      "Georgetown, DC",
      "Dupont Circle, DC",
      "Shaw, DC",
      "Adams Morgan, DC",
      "Southwest Waterfront, DC"
    ],
    aliases: [
      "washington dc",
      "washington, dc",
      "washington d.c.",
      "district of columbia",
      "dc",
      "capitol hill",
      "navy yard",
      "georgetown",
      "dupont circle",
      "shaw",
      "adams morgan",
      "southwest waterfront"
    ],
    zips: ["20001", "20002", "20003", "20004", "20005", "20006", "20007", "20008", "20009", "20010", "20011", "20012", "20015", "20016", "20017", "20018", "20019", "20020", "20024", "20032", "20036", "20037"],
    zipPrefixes: ["200"],
    tier: "extended",
    travelFee: 20
  }
];

window.SERVICE_AREA_META_KEY = "rs_service_area_meta";

window.SERVICE_AREA_TOWN_NOTICE = {
  title: "Don't see your town listed?",
  lead: "Contact us!",
  body:
    "We proudly serve Southern Maryland and surrounding communities throughout St. Mary's, Charles, Calvert, Prince George's, Anne Arundel counties, and Washington, DC.",
  contactHref: "/contact"
};

window.OUTSIDE_AREA_DEFAULT = {
  name: "Extended travel zone",
  tier: "outside",
  travelFee: 35
};

function renderServiceAreaTownNotice() {
  const target = document.querySelector("[data-service-area-town-notice]");
  const notice = window.SERVICE_AREA_TOWN_NOTICE;
  if (!target || !notice) return;

  const escape = (value) =>
    String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  target.innerHTML = `
    <p class="service-area-town-notice-text">
      <strong>${escape(notice.title)}</strong>
      <a class="text-link" href="${escape(notice.contactHref)}">${escape(notice.lead)}</a>
      ${escape(notice.body)}
    </p>`;
}

window.renderServiceAreaTownNotice = renderServiceAreaTownNotice;
