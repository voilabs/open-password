import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { GetStaticProps } from "next";
import { MDXRemote, type MDXRemoteSerializeResult } from "next-mdx-remote";
import { serialize } from "next-mdx-remote/serialize";
import { container, PageLayout } from "@/components/PageParts";
import { Seo } from "@/components/Seo";
import type { I18n } from "@/lib/i18n";
import { loadI18n } from "@/lib/i18n-server";

type Props = { i18n: I18n; policy: MDXRemoteSerializeResult };
export const getStaticProps: GetStaticProps<Props> = async () => ({ props: {
  i18n: loadI18n("en"),
  policy: await serialize(await readFile(resolve(process.cwd(), "content/privacy.md"), "utf8")),
} });

export default function Privacy({ policy }: Props) {
  return <PageLayout><Seo title="Privacy Policy | Open Password" description="How Open Password handles encrypted vaults, storage, screen capture and account data." path="/privacy" />
    <section className={`${container} py-20 lg:py-28`}><article className="mx-auto max-w-[800px] [&_h1]:mb-8 [&_h1]:font-display [&_h1]:text-5xl [&_h1]:font-medium [&_h1]:tracking-tight [&_h2]:mt-10 [&_h2]:mb-4 [&_h2]:font-display [&_h2]:text-2xl [&_p]:my-4 [&_li]:my-2 [&_ul]:list-disc [&_ul]:pl-6"><MDXRemote {...policy} /></article></section>
  </PageLayout>;
}
