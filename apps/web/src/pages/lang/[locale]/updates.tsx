import type { GetStaticPaths, GetStaticProps } from "next";
import type { I18n } from "@/lib/i18n";
import { loadI18n, OTHER_LOCALES } from "@/lib/i18n-server";
import UpdatesPage from "../../updates";

export const getStaticPaths: GetStaticPaths = async () => ({ paths: OTHER_LOCALES.map((l) => ({ params: { locale: l.code } })), fallback: false });
export const getStaticProps: GetStaticProps<{ i18n: I18n }> = async ({ params }) => ({ props: { i18n: loadI18n(String(params?.locale)) } });
export default UpdatesPage;
