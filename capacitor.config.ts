import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.levelia.focus",
  appName: "Levelia Focus",
  webDir: "public",
  server: {
    url: "https://levelia-focus.vercel.app",
    cleartext: false,
    androidScheme: "https",
  },
  android: {
    backgroundColor: "#060913",
    allowMixedContent: false,
  },
  plugins: {
    StatusBar: {
      style: "DARK",
      backgroundColor: "#060913",
      overlaysWebView: false,
    },
  },
};

export default config;
