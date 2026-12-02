/// <reference types="vite/client" />

interface Window {
  urbansenseDesktop?: {
    apiUrl: string;
    token: string;
    platform: string;
    getSecret: (name: string) => Promise<string | null>;
    setSecret: (name: string, value: string) => Promise<boolean>;
    pickFolder: () => Promise<string | null>;
  };
}

declare module "*.geojson?raw" {
  const value: string;
  export default value;
}
