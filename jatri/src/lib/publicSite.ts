/** The public crawlable origin, independent of deployment and OAuth hosts. */
export const PUBLIC_SITE_ORIGIN = "https://www.jaatri.in";

export const PUBLIC_SITE_TITLE = "Jaatri (যাত্ৰী) | Book Local & Intercity Rides in Assam";
export const PUBLIC_SITE_DESCRIPTION =
  "Plan rides in Guwahati and across Assam with Jaatri. Compare cab, auto and bike options, check estimated fares, and choose your pickup and destination.";

const home = new URL("/", PUBLIC_SITE_ORIGIN).href;
const provider = `${home}#organization`;
const website = `${home}#website`;
const previewImage = `${home}#primaryimage`;

/** Public, directly fetchable social and search preview. Keep dimensions in sync with the asset. */
export const PUBLIC_SITE_PREVIEW = {
  url: new URL("/previews/jaatri-assam-road.jpg", home).href,
  width: 1200,
  height: 630,
  type: "image/jpeg",
  alt: "A car on a winding road through Assam-inspired green valleys and hills",
} as const;

// Google uses this on the homepage as a site-name hint, not a rank guarantee.
export const PUBLIC_HOME_STRUCTURED_DATA = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": website,
      url: home,
      name: "Jaatri",
      alternateName: "যাত্ৰী",
      publisher: { "@id": provider },
    },
    {
      "@type": "WebPage",
      "@id": `${home}#webpage`,
      url: home,
      name: PUBLIC_SITE_TITLE,
      description: PUBLIC_SITE_DESCRIPTION,
      isPartOf: { "@id": website },
      primaryImageOfPage: { "@id": previewImage },
    },
    {
      "@type": "ImageObject",
      "@id": previewImage,
      contentUrl: PUBLIC_SITE_PREVIEW.url,
      url: PUBLIC_SITE_PREVIEW.url,
      width: PUBLIC_SITE_PREVIEW.width,
      height: PUBLIC_SITE_PREVIEW.height,
      encodingFormat: PUBLIC_SITE_PREVIEW.type,
      description: PUBLIC_SITE_PREVIEW.alt,
    },
    {
      "@type": "Organization",
      "@id": provider,
      url: home,
      name: "Jaatri",
      alternateName: "যাত্ৰী",
      logo: new URL("/logojatri.png", home).href,
      description: PUBLIC_SITE_DESCRIPTION,
    },
  ],
};
