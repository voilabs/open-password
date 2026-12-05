import type { GetStaticPaths, GetStaticProps } from "next";
import type { Group } from "@/content/site";
import type { I18n } from "@/lib/i18n";
import { loadGroups, loadI18n, OTHER_LOCALES } from "@/lib/i18n-server";
import FaqPage from "../../faq";

type Props = { i18n: I18n; groups: Group[] };

export const getStaticPaths: GetStaticPaths = async () => ({
  paths: OTHER_LOCALES.map((l) => ({ params: { locale: l.code } })),
  fallback: false,
});

export const getStaticProps: GetStaticProps<Props> = async ({ params }) => {
  const locale = String(params?.locale);
  return { props: { i18n: loadI18n(locale), groups: loadGroups(locale) } };
};

export default FaqPage;
