import type { GetServerSideProps } from "next";
import { SITE } from "@/content/site";

/* /robots.txt: everything may be crawled; points crawlers at the sitemap */
export const getServerSideProps: GetServerSideProps = async ({ res }) => {
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.write(`User-agent: *\nAllow: /\n\nSitemap: ${SITE.url}/sitemap.xml\n`);
  res.end();
  return { props: {} };
};

export default function Robots() {
  return null;
}
