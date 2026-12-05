import "@/styles/globals.css";
import type { AppProps } from "next/app";
import { type I18n, I18nProvider } from "@/lib/i18n";

export default function App({ Component, pageProps }: AppProps<{ i18n?: I18n }>) {
  return (
    <I18nProvider value={pageProps.i18n}>
      <Component {...pageProps} />
    </I18nProvider>
  );
}
