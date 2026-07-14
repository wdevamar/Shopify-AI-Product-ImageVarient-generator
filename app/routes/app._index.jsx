import { useEffect } from "react";
import { useFetcher } from "@remix-run/react";
import {
  Page,
  Layout,
  Text,
  Card,
  Button,
  BlockStack,
  Box,
  InlineStack,
  Banner,
} from "@shopify/polaris";
import { ImageIcon, ProductIcon } from "@shopify/polaris-icons";
import { TitleBar } from "@shopify/app-bridge-react";
import { authenticate } from "../shopify.server";

export const loader = async ({ request }) => {
  await authenticate.admin(request);
  return null;
};

export default function Index() {
  return (
    <Page>
      <TitleBar title="myimage – AI Product Views" />
      <BlockStack gap="500">
        <Layout>
          <Layout.Section>
            <Card>
              <BlockStack gap="400">
                <BlockStack gap="200">
                  <Text as="h2" variant="headingLg">
                    🎨 AI Product Image Generator
                  </Text>
                  <Text variant="bodyMd" as="p" tone="subdued">
                    Automatically generate front, back, side, and detail views
                    of your products using AI — then add them directly to your
                    product gallery with one click.
                  </Text>
                </BlockStack>

                <Banner tone="info">
                  <Text as="p">
                    You can also use the <strong>Generate Views</strong> button
                    directly on any product page via the Admin Action menu.
                  </Text>
                </Banner>

                <InlineStack gap="300">
                  <Button
                    url="/app/generate-images"
                    variant="primary"
                    icon={ImageIcon}
                  >
                    Open Image Generator
                  </Button>
                </InlineStack>
              </BlockStack>
            </Card>
          </Layout.Section>

          <Layout.Section variant="oneThird">
            <Card>
              <BlockStack gap="200">
                <Text as="h2" variant="headingMd">
                  How it works
                </Text>
                <BlockStack gap="300">
                  {[
                    {
                      step: "1",
                      text: "Open a product or the generator page",
                    },
                    {
                      step: "2",
                      text: 'Click "Generate Views" next to any product',
                    },
                    {
                      step: "3",
                      text: "AI generates front, back, side & detail images",
                    },
                    {
                      step: "4",
                      text: "Images are saved to the product gallery automatically",
                    },
                  ].map(({ step, text }) => (
                    <InlineStack key={step} gap="200" blockAlign="center">
                      <Box
                        background="bg-fill-brand"
                        borderRadius="full"
                        padding="100"
                        minWidth="24px"
                      >
                        <Text
                          as="span"
                          variant="bodySm"
                          fontWeight="bold"
                          tone="text-inverse"
                        >
                          {step}
                        </Text>
                      </Box>
                      <Text as="p" variant="bodyMd">
                        {text}
                      </Text>
                    </InlineStack>
                  ))}
                </BlockStack>
              </BlockStack>
            </Card>
          </Layout.Section>
        </Layout>
      </BlockStack>
    </Page>
  );
}
