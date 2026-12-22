import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.levelia.focus",
  appName: "Levelia Focus",
  webDir: "out",
  server: {
    cleartext: false,
    androidScheme: "https",
  },
  android: {
    backgroundColor: "#0E0F12",
    allowMixedContent: false,
  },
  plugins: {
    StatusBar: {
      style: "DARK",
      backgroundColor: "#0E0F12",
      overlaysWebView: false,
    },
  },
};

export default config;
