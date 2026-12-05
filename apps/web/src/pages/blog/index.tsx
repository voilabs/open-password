import type { GetStaticProps } from "next";
import { BlogIndex } from "@/components/Blog";
import { getPosts, type PostMeta } from "@/lib/blog";
import type { I18n } from "@/lib/i18n";
import { loadI18n } from "@/lib/i18n-server";

export const getStaticProps: GetStaticProps<{ i18n: I18n; posts: PostMeta[] }> = async () => ({
  props: { i18n: loadI18n("tr"), posts: getPosts("tr") },
});

export default function Page({ posts }: { posts: PostMeta[] }) {
  return <BlogIndex locale="tr" posts={posts} />;
}
