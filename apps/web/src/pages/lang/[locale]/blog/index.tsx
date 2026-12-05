import type { GetStaticPaths, GetStaticProps } from "next";
import { BlogIndex } from "@/components/Blog";
import { getPosts, type PostMeta } from "@/lib/blog";
import type { I18n } from "@/lib/i18n";
import { loadI18n, OTHER_LOCALES } from "@/lib/i18n-server";

type Props = { i18n: I18n; locale: string; posts: PostMeta[] };

export const getStaticPaths: GetStaticPaths = async () => ({
  paths: OTHER_LOCALES.map((l) => ({ params: { locale: l.code } })),
  fallback: false,
});

export const getStaticProps: GetStaticProps<Props> = async ({ params }) => {
  const locale = String(params?.locale);
  return { props: { i18n: loadI18n(locale), locale, posts: getPosts(locale) } };
};

export default function Page({ locale, posts }: Props) {
  return <BlogIndex locale={locale} posts={posts} />;
}
