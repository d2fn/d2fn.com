import { feature } from "topojson-client";
import world from "world-atlas/countries-110m.json";
import us from "us-atlas/states-10m.json";

// Only loaded when the detailed tiles are unavailable.
export function outlineMap(L) {
  const countries = feature(world, world.objects.countries).features;
  const states = feature(us, us.objects.states).features;
  return L.geoJSON([...countries.filter(country => country.id !== "840"), ...states], {
    attribution: "Natural Earth · U.S. Census Bureau",
    style: { color: "#988974", weight: 1, fillColor: "#fbf8f2", fillOpacity: 1 },
    onEachFeature(item, layer) {
      layer.bindTooltip(item.properties.name, { sticky: true });
    },
  });
}
