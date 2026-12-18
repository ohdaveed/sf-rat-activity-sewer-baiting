/// <reference types="google.maps" />

interface ImportMetaEnv {
  readonly VITE_GOOGLEMAPS_API_KEY: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
