import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Catatin — Personal Second Brain",
    short_name: "Catatin",
    description:
      "Catat apapun tanpa mikir: keseharian, keuangan, gym, jadwal, materi, kategori custom, dan brankas password terenkripsi.",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#faf9f7",
    theme_color: "#111215",
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    // Android Web Share Target — allows sharing text, links, photos & screenshots directly from WA / Gallery / Browser
    share_target: {
      action: "/share-target",
      method: "POST",
      enctype: "multipart/form-data",
      params: {
        title: "title",
        text: "text",
        url: "url",
        files: [
          {
            name: "media",
            accept: ["image/*", "audio/*"],
          },
        ],
      },
    } as MetadataRoute.Manifest["share_target"],
  };
}
