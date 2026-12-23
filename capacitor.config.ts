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
    backgroundColor: "#0D0F14",
    allowMixedContent: false,
  },
  plugins: {
    StatusBar: {
      style: "DARK",
      backgroundColor: "#0D0F14",
      overlaysWebView: false,
    },
  },
};

export default config;
