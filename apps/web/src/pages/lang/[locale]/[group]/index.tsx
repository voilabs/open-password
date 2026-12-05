import type { GetStaticPaths, GetStaticProps } from "next";
import { GROUP_SLUGS, type Group } from "@/content/site";
import type { I18n } from "@/lib/i18n";
import { loadGroup, loadI18n, OTHER_LOCALES } from "@/lib/i18n-server";
import GroupPage from "../../../[group]/index";

type Props = { i18n: I18n; group: Group };

export const getStaticPaths: GetStaticPaths = async () => ({
  paths: OTHER_LOCALES.flatMap((l) => GROUP_SLUGS.map((group) => ({ params: { locale: l.code, group } }))),
  fallback: false,
});

export const getStaticProps: GetStaticProps<Props> = async ({ params }) => {
  const locale = String(params?.locale);
  const g = loadGroup(locale, String(params?.group));
  if (!g) return { notFound: true };
  return { props: { i18n: loadI18n(locale), group: g } };
};

export default GroupPage;
