import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Періодизація — пауерліфтинг",
    short_name: "Періодизація",
    description: "План тренувань, щоденник і AI-тренер",
    start_url: "/",
    display: "standalone",
    background_color: "#121211",
    theme_color: "#c2410c",
    lang: "uk",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
