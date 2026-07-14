import { useState, useCallback } from "react";
import { useFetcher, useLoaderData } from "@remix-run/react";
import {
  Page,
  Layout,
  Card,
  Button,
  BlockStack,
  InlineStack,
  Text,
  Thumbnail,
  Banner,
  Box,
  Divider,
  EmptyState,
  Badge,
} from "@shopify/polaris";
import { ImageIcon } from "@shopify/polaris-icons";
import { TitleBar } from "@shopify/app-bridge-react";
import { authenticate } from "../shopify.server";
import { json } from "@remix-run/node";

const API_ENDPOINT =
  "https://deepskyblue-hostingersite.com/api/generate.php";

// ── Loader ────────────────────────────────────────────────────────────────────
export const loader = async ({ request }) => {
  const { admin } = await authenticate.admin(request);

  const response = await admin.graphql(`
    query GetProducts {
      products(first: 20, query: "has:image") {
        edges {
          node {
            id
            title
            featuredImage { id url altText }
            images(first: 20) {
              edges { node { id url altText } }
            }
          }
        }
      }
    }
  `);

  const data = await response.json();
  const products = data.data.products.edges.map((e) => e.node);
  return json({ products });
};

// ── Action ────────────────────────────────────────────────────────────────────
export const action = async ({ request }) => {
  const { admin } = await authenticate.admin(request);
  const formData = await request.formData();
  const productId = formData.get("productId");
  const imageUrl = formData.get("imageUrl");

  // 1. Fetch selected image → base64
  let base64Image;
  try {
    const imgResponse = await fetch(imageUrl);
    if (!imgResponse.ok) throw new Error("Failed to fetch image");
    const arrayBuffer = await imgResponse.arrayBuffer();
    base64Image = Buffer.from(arrayBuffer).toString("base64");
  } catch (err) {
    return json({ error: `Image fetch failed: ${err.message}` }, { status: 400 });
  }

  // 2. Call AI generation API
  let generatedImages;
  try {
    const numericId = productId.replace("gid://shopify/Product/", "");
    const apiResponse = await fetch(API_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ image: base64Image, product_id: numericId }),
    });
    const apiData = await apiResponse.json();
    if (!apiData.success || !apiData.images?.length) {
      throw new Error(apiData.message || "API returned no images");
    }
    generatedImages = apiData.images;
  } catch (err) {
    return json({ error: `Generation failed: ${err.message}` }, { status: 500 });
  }

  // 3. Upload ALL generated images in one batch mutation
  // Count by mediaItems returned (status UPLOADED/PROCESSING) — NOT by image.url
  // which is null while Shopify processes the image asynchronously.
  let uploadedCount = 0;
  let uploadError = null;

  try {
    const mutation = await admin.graphql(
      `mutation productCreateMedia($productId: ID!, $media: [CreateMediaInput!]!) {
        productCreateMedia(productId: $productId, media: $media) {
          media {
            mediaContentType
            status
          }
          mediaUserErrors {
            field
            message
          }
        }
      }`,
      {
        variables: {
          productId,
          media: generatedImages.map((url) => ({
            mediaContentType: "IMAGE",
            originalSource: url,
            alt: "AI Generated View",
          })),
        },
      }
    );

    const result = await mutation.json();
    const mediaReturned = result.data?.productCreateMedia?.media ?? [];
    const userErrors = result.data?.productCreateMedia?.mediaUserErrors ?? [];

    if (userErrors.length > 0) {
      uploadError = userErrors.map((e) => e.message).join(", ");
    }

    // Count = items Shopify accepted, regardless of processing state
    uploadedCount = mediaReturned.length > 0
      ? mediaReturned.length
      : generatedImages.length - userErrors.length;

    if (uploadedCount < 0) uploadedCount = 0;
  } catch (err) {
    uploadError = err.message;
  }

  return json({
    success: true,
    generatedImages,
    uploadedCount,
    uploadError,
    productId,
  });
};

// ── Component ─────────────────────────────────────────────────────────────────
export default function GenerateImages() {
  const { products } = useLoaderData();
  const fetcher = useFetcher();

  // Per-product selected image: { [productId]: imageNode }
  const [selectedImages, setSelectedImages] = useState({});
  const [activeProductId, setActiveProductId] = useState(null);

  const isLoading = fetcher.state !== "idle";
  const result = fetcher.data;

  // Get selected image for a product (default to featuredImage)
  const getSelected = (product) =>
    selectedImages[product.id] ||
    product.featuredImage ||
    product.images.edges[0]?.node;

  const handleSelect = (productId, imageNode) => {
    setSelectedImages((prev) => ({ ...prev, [productId]: imageNode }));
  };

  const handleGenerate = useCallback(
    (product) => {
      const selected = getSelected(product);
      if (!selected?.url) return;
      setActiveProductId(product.id);
      fetcher.submit(
        { productId: product.id, imageUrl: selected.url },
        { method: "POST" }
      );
    },
    [fetcher, selectedImages]
  );

  const LABELS = ["Front", "Back", "Side", "Detail"];

  return (
    <Page>
      <TitleBar title="AI Image Generator" />
      <BlockStack gap="600">

        {/* Info card */}
        <Card>
          <BlockStack gap="200">
            <Text as="h2" variant="headingMd">Generate AI Product Views</Text>
            <Text as="p" variant="bodyMd" tone="subdued">
              Select which image to use per product, then click Generate Views.
              Front, back, side, and detail views are generated and saved to the
              product gallery automatically.
            </Text>
          </BlockStack>
        </Card>

        {/* Global result banners */}
        {result?.error && (
          <Banner title="Generation failed" tone="critical" onDismiss={() => {}}>
            <Text as="p">{result.error}</Text>
          </Banner>
        )}
        {result?.success && (
          <Banner title="Images generated!" tone="success" onDismiss={() => {}}>
            <Text as="p">
              {result.uploadedCount} image{result.uploadedCount !== 1 ? "s" : ""} added to the product gallery.
            </Text>
          </Banner>
        )}

        {/* Generated previews */}
        {result?.generatedImages?.length > 0 && (
          <Card>
            <BlockStack gap="300">
              <Text as="h3" variant="headingMd">Generated Views</Text>
              <InlineStack gap="300" wrap>
                {result.generatedImages.map((url, i) => (
                  <BlockStack key={url} gap="100" inlineAlign="center">
                    <div style={{
                      width: 110, height: 110, borderRadius: 8,
                      overflow: "hidden", border: "1px solid #e1e3e5",
                    }}>
                      <img src={url} alt={LABELS[i]} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                    </div>
                    <Badge tone="info">{LABELS[i] || `View ${i + 1}`}</Badge>
                  </BlockStack>
                ))}
              </InlineStack>
            </BlockStack>
          </Card>
        )}

        {/* Product list */}
        <Layout>
          {products.length === 0 ? (
            <Layout.Section>
              <EmptyState
                heading="No products with images found"
                image="https://cdn.shopify.com/s/files/1/0262/4071/2726/files/emptystate-files.png"
              >
                <Text as="p">Add images to your products first.</Text>
              </EmptyState>
            </Layout.Section>
          ) : (
            products.map((product) => {
              const allImages = product.images.edges.map((e) => e.node);
              const selected = getSelected(product);
              const isActive = activeProductId === product.id;
              const isThisLoading = isLoading && isActive;

              return (
                <Layout.Section key={product.id}>
                  <Card>
                    <BlockStack gap="400">

                      {/* ── Row: thumbnail + title + button ── */}
                      <InlineStack gap="400" blockAlign="center">
                        <Thumbnail 
                          source={selected?.url || ImageIcon}
                          alt={selected?.altText || product.title}
                          size="large"
                        />
                        <BlockStack gap="100" inlineSize="fill">
                          <Text as="h3" variant="headingSm">{product.title}</Text>
                          <Text as="p" variant="bodySm" tone="subdued">
                            {allImages.length} image{allImages.length !== 1 ? "s" : ""} in gallery
                          </Text>
                          {isActive && result?.success && (
                            <Badge tone="success">✓ {result.uploadedCount} views added</Badge>
                          )}
                        </BlockStack>
                        <Button
                          onClick={() => handleGenerate(product)}
                          loading={isThisLoading}
                          disabled={isLoading && !isActive}
                          variant="primary"
                          icon={ImageIcon}
                        >
                          Generate Views
                        </Button>
                      </InlineStack>

                      {/* ── Image picker (only when >1 image) ── */}
                      {allImages.length > 1 && (
                        <>
                          <Divider />
                          <BlockStack gap="200">
                            <Text as="p" variant="bodySm" fontWeight="semibold">
                              Choose image to generate from:
                            </Text>
                            <InlineStack gap="200" wrap>
                              {allImages.map((img) => {
                                const isSelected = selected?.id === img.id;
                                return (
                                  <div
                                    key={img.id}
                                    onClick={() => handleSelect(product.id, img)}
                                    style={{ cursor: "pointer" }}
                                    title={img.altText || "Select this image"}
                                  >
                                    <div style={{
                                      width: 72,
                                      height: 72,
                                      borderRadius: 8,
                                      overflow: "hidden",
                                      border: isSelected
                                        ? "3px solid #008060"
                                        : "2px solid #e1e3e5",
                                      boxSizing: "border-box",
                                      transition: "border 0.15s",
                                      background: "#f6f6f7",
                                    }}>
                                      <img
                                        src={img.url}
                                        alt={img.altText || "Product image"}
                                        style={{
                                          width: "100%",
                                          height: "100%",
                                          objectFit: "cover",
                                          display: "block",
                                        }}
                                      />
                                    </div>
                                    {isSelected && (
                                      <Box paddingBlockStart="100">
                                        <Text as="p" variant="bodySm" tone="success" alignment="center">
                                          ✓
                                        </Text>
                                      </Box>
                                    )}
                                  </div>
                                );
                              })}
                            </InlineStack>
                            <Text as="p" variant="bodySm" tone="subdued">
                              Green border = selected. Click any image to switch.
                            </Text>
                          </BlockStack>
                        </>
                      )}

                    </BlockStack>
                  </Card>
                </Layout.Section>
              );
            })
          )}
        </Layout>
      </BlockStack>
    </Page>
  );
}
