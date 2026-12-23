import { Box, Container, Flex, Separator, Text } from "@radix-ui/themes"
import Link from "next/link"
import { REPO, STUDIO } from "@/lib/site"
import { Mark } from "./brand"

type Page = "home" | "docs" | "playground"

export function SiteHeader({ current }: { current: Page }) {
  const item = (href: string, label: string, page?: Page) => (
    <Link href={href} className="nav-link" aria-current={page === current ? "page" : undefined}>{label}</Link>
  )
  return (
    <header className="site-header">
      <a href="#main" className="skip">Skip to content</a>
      <Container size="4" px={{ initial: "4", sm: "5" }}>
        <Flex align="center" justify="between" gap="3" py="2">
          <Link href="/" className="brand" aria-label="Fairlead home"><Mark /> Fairlead</Link>
          <nav aria-label="Main">
            <Flex align="center" gap={{ initial: "0", sm: "1" }}>
              {item("/docs", "Docs", "docs")}
              {item("/playground", "Playground", "playground")}
              <a href={REPO} className="nav-link" rel="noopener">GitHub</a>
            </Flex>
          </nav>
        </Flex>
      </Container>
    </header>
  )
}

export function SiteFooter() {
  return (
    <Box asChild mt="9">
      <footer>
        <Separator size="4" />
        <Container size="4" px={{ initial: "4", sm: "5" }} py="6">
          <Flex direction={{ initial: "column", sm: "row" }} gap="3" justify="between">
            <Text as="p" size="2" color="gray" m="0">
              Fairlead is a Boolean Works product · <a className="plain-link" href={STUDIO}>booleanworks.com</a>
            </Text>
            <Text as="p" size="2" color="gray" m="0">Business details shown are sample content. Thornbeck Physiotherapy is fictional.</Text>
          </Flex>
        </Container>
      </footer>
    </Box>
  )
}
