import { PublicFooter, PublicHeader } from "@/components/layout/PublicHeader";

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return <><PublicHeader /><main>{children}</main><PublicFooter /></>;
}
