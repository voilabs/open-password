import type { GetStaticPaths, GetStaticProps } from "next";
import { BlogPost } from "@/components/Blog";
import { getPost, getPosts, getSlugs, type Post, type PostMeta } from "@/lib/blog";
import type { I18n } from "@/lib/i18n";
import { loadI18n } from "@/lib/i18n-server";

const LOCALE = "tr" as const;
type Props = { i18n: I18n; post: Post; more: PostMeta[] };

export const getStaticPaths: GetStaticPaths = async () => ({
  paths: getSlugs(LOCALE).map((slug) => ({ params: { slug } })),
  fallback: false,
});

export const getStaticProps: GetStaticProps<Props> = async ({ params }) => {
  const slug = String(params?.slug);
  return {
    props: {
      i18n: loadI18n(LOCALE),
      post: await getPost(LOCALE, slug),
      more: getPosts(LOCALE).filter((p) => p.slug !== slug).slice(0, 3),
    },
  };
};

export default function Page({ post, more }: Props) {
  return <BlogPost post={post} more={more} />;
}
