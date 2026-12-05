import type { GetStaticPaths, GetStaticProps } from "next";
import { BlogPost } from "@/components/Blog";
import { getPost, getPosts, getSlugs, type Post, type PostMeta } from "@/lib/blog";
import type { I18n } from "@/lib/i18n";
import { loadI18n, OTHER_LOCALES } from "@/lib/i18n-server";

type Props = { i18n: I18n; post: Post; more: PostMeta[] };

export const getStaticPaths: GetStaticPaths = async () => ({
  paths: OTHER_LOCALES.flatMap((l) => getSlugs(l.code).map((slug) => ({ params: { locale: l.code, slug } }))),
  fallback: false,
});

export const getStaticProps: GetStaticProps<Props> = async ({ params }) => {
  const locale = String(params?.locale);
  const slug = String(params?.slug);
  return {
    props: {
      i18n: loadI18n(locale),
      post: await getPost(locale, slug),
      more: getPosts(locale).filter((p) => p.slug !== slug).slice(0, 3),
    },
  };
};

export default function Page({ post, more }: Props) {
  return <BlogPost post={post} more={more} />;
}
