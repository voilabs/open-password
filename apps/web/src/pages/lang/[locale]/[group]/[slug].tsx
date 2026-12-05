import type { GetStaticPaths, GetStaticProps } from "next";
import type { Group, Item } from "@/content/site";
import type { I18n } from "@/lib/i18n";
import { loadGroup, loadGroups, loadI18n, OTHER_LOCALES } from "@/lib/i18n-server";
import ItemPage from "../../../[group]/[slug]";

type Props = { i18n: I18n; group: Group; item: Item };

export const getStaticPaths: GetStaticPaths = async () => {
  const groups = loadGroups("tr");
  return {
    paths: OTHER_LOCALES.flatMap((l) =>
      groups.flatMap((g) => g.items.map((it) => ({ params: { locale: l.code, group: g.slug, slug: it.slug } }))),
    ),
    fallback: false,
  };
};

export const getStaticProps: GetStaticProps<Props> = async ({ params }) => {
  const locale = String(params?.locale);
  const groupSlug = String(params?.group);
  const slug = String(params?.slug);
  const g = loadGroup(locale, groupSlug);
  const it = g?.items.find((x) => x.slug === slug);
  if (!g || !it) return { notFound: true };
  return { props: { i18n: loadI18n(locale, { tools: groupSlug === "tools" }), group: g, item: it } };
};

export default ItemPage;
