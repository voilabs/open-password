import Document, { type DocumentContext, type DocumentInitialProps, Head, Html, Main, NextScript } from "next/document";
import { findLocale, hreflang } from "@/content/locales";

type Props = DocumentInitialProps & { lang: string; dir: "ltr" | "rtl" };

/* the page's language decides <html lang> and, for Arabic, Persian and Hebrew, the reading direction */
export default class SiteDocument extends Document<Props> {
  static async getInitialProps(ctx: DocumentContext): Promise<Props> {
    const initial = await Document.getInitialProps(ctx);
    const code = ctx.pathname.startsWith("/lang/") ? String(ctx.query.locale ?? "tr") : ctx.pathname.startsWith("/en/") ? "en" : "tr";
    const l = findLocale(code);
    return { ...initial, lang: hreflang(l?.code ?? "tr"), dir: l?.dir ?? "ltr" };
  }

  render() {
    return (
    <Html lang={this.props.lang} dir={this.props.dir}>
      <Head>
        <link rel="icon" href="/favicon.ico" sizes="32x32" />
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@500;600;700&family=Instrument+Sans:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap"
          rel="stylesheet"
        />
      </Head>
      <body>
        <Main />
        <NextScript />
      </body>
    </Html>
    );
  }
}
