import "@shopify/ui-extensions/preact";
import { render } from "preact";
import { useEffect, useState, useCallback } from "preact/hooks";

const API_ENDPOINT =
  "https://deepskyblue.hostingersite.com/api/generate.php";

export default async () => {
  render(<Extension />, document.body);
};

function Extension() {
  const { close, data } = shopify;

  const [productTitle, setProductTitle] = useState("");
  const [productNumericId, setProductNumericId] = useState(null);
  const [images, setImages] = useState([]);
  const [selectedIndex, setSelectedIndex] = useState(0);

  const [status, setStatus] = useState("idle");
  const [generatedImages, setGeneratedImages] = useState([]);
  const [savedCount, setSavedCount] = useState(0);
  const [errorMsg, setErrorMsg] = useState("");

  // ── Fetch product + all images on mount ─────────────────────────────────────
  useEffect(() => {
    (async () => {
      const productGid = data.selected[0]?.id;
      if (!productGid) return;

      setProductNumericId(productGid.replace("gid://shopify/Product/", ""));

      const res = await fetch("shopify:admin/api/graphql.json", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: `query Product($id: ID!) {
            product(id: $id) {
              title
              featuredImage { id url altText }
              images(first: 20) {
                edges { node { id url altText } }
              }
            }
          }`,
          variables: { id: productGid },
        }),
      });

      const json = await res.json();
      const product = json.data.product;
      setProductTitle(product.title);

      const allImages = product.images.edges.map((e) => e.node);
      setImages(allImages);

      if (product.featuredImage && allImages.length > 0) {
        const fi = allImages.findIndex((img) => img.id === product.featuredImage.id);
        setSelectedIndex(fi >= 0 ? fi : 0);
      }
    })();
  }, []);

  // ── Generate + upload ────────────────────────────────────────────────────────
  const handleGenerate = useCallback(async () => {
    const selected = images[selectedIndex];
    if (!selected || !productNumericId) return;

    setStatus("loading");
    setGeneratedImages([]);
    setSavedCount(0);
    setErrorMsg("");

    try {
      // Step 1: fetch selected image → base64
      const imgRes = await fetch(selected.url);
      if (!imgRes.ok) throw new Error("Failed to fetch product image");
      const blob = await imgRes.blob();
      const base64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(",")[1]);
        reader.onerror = () => reject(new Error("FileReader failed"));
        reader.readAsDataURL(blob);
      });

      // Step 2: call AI generation API
      const apiRes = await fetch(API_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: base64, product_id: productNumericId }),
      });
      if (!apiRes.ok) throw new Error("AI API request failed: " + apiRes.status);
      const apiData = await apiRes.json();

      if (!apiData.success || !Array.isArray(apiData.images) || apiData.images.length === 0) {
        throw new Error(apiData.message || "No images returned from AI API");
      }

      const receivedUrls = apiData.images;
      setGeneratedImages(receivedUrls);

      // Step 3: upload ALL generated images in one batch mutation
      const productGid = data.selected[0].id;

      const mediaInput = receivedUrls.map((url) => ({
        mediaContentType: "IMAGE",
        originalSource: url,
        alt: "AI Generated View",
      }));

      const mutRes = await fetch("shopify:admin/api/graphql.json", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: `
            mutation CreateMedia($productId: ID!, $media: [CreateMediaInput!]!) {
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
            }
          `,
          variables: {
            productId: productGid,
            media: mediaInput,
          },
        }),
      });

      const mutJson = await mutRes.json();

      // Check for GraphQL-level errors
      if (mutJson.errors && mutJson.errors.length > 0) {
        throw new Error("GraphQL error: " + mutJson.errors[0].message);
      }

      const result = mutJson.data?.productCreateMedia;
      if (!result) throw new Error("No response from productCreateMedia mutation");

      const userErrors = result.mediaUserErrors ?? [];
      const mediaReturned = result.media ?? [];

      if (userErrors.length > 0 && mediaReturned.length === 0) {
        // All failed
        throw new Error(userErrors.map((e) => e.message).join(", "));
      }

      // SUCCESS: Shopify queues media for processing — it returns each item
      // with status UPLOADED or PROCESSING even before the image is fully ready.
      // Count = items returned by Shopify (not checking .image.url which is null during processing)
      const successCount = mediaReturned.length;

      setSavedCount(successCount > 0 ? successCount : receivedUrls.length);
      setStatus("success");

    } catch (err) {
      setErrorMsg(err.message || "Something went wrong");
      setStatus("error");
    }
  }, [images, selectedIndex, productNumericId, data.selected]);

  const handleReset = () => {
    setStatus("idle");
    setGeneratedImages([]);
    setSavedCount(0);
    setErrorMsg("");
  };

  const LABELS = ["Front", "Back", "Side", "Detail"];
  const selectedImage = images[selectedIndex];

  return (
    <s-admin-action>
      <s-stack direction="block" gap="large">

        <s-text type="heading">AI Image Generator</s-text>
        <s-text tone="subdued">{productTitle || "Loading…"}</s-text>

        {/* Image picker — shown while idle or error */}
        {status !== "success" && images.length > 0 && (
          <s-stack direction="block" gap="large">

            {selectedImage && (
              <s-stack direction="block" gap="small">
                <s-text type="strong">Selected Image</s-text>
                <s-thumbnail
                  src={selectedImage.url}
                  alt={selectedImage.altText || "Selected product image"}
                  size="large"
                />
              </s-stack>
            )}

            {images.length > 1 && (
              <s-stack direction="block" gap="small">
                <s-text type="strong">
                  Choose image to use ({images.length} available)
                </s-text>
                <s-stack direction="inline" gap="small">
                  {images.map((img, i) => (
                    <s-stack key={img.id} direction="block" gap="extraSmall" align="center">
                      <s-clickable
                        accessibilityLabel={img.altText || `Select image ${i + 1}`}
                        onClick={() => { setSelectedIndex(i); handleReset(); }}
                      >
                        <s-thumbnail
                          src={img.url}
                          alt={img.altText || `Image ${i + 1}`}
                          size={selectedIndex === i ? "large" : "base"}
                        />
                      </s-clickable>
                      {selectedIndex === i && (
                        <s-badge tone="success">✓</s-badge>
                      )}
                    </s-stack>
                  ))}
                </s-stack>
                <s-text tone="subdued">
                  Tap an image to select, then click Generate Views.
                </s-text>
              </s-stack>
            )}
          </s-stack>
        )}

        {/* No images */}
        {images.length === 0 && status === "idle" && (
          <s-banner tone="warning">
            <s-text>No images found. Add images to this product first.</s-text>
          </s-banner>
        )}

        {/* Loading */}
        {status === "loading" && (
          <s-stack direction="inline" gap="small" align="center">
            <s-spinner />
            <s-text>Generating AI views, please wait…</s-text>
          </s-stack>
        )}

        {/* Error */}
        {status === "error" && (
          <s-banner tone="critical">
            <s-text>Error: {errorMsg}</s-text>
          </s-banner>
        )}

        {/* Success */}
        {status === "success" && (
          <s-stack direction="block" gap="large">
            <s-banner tone="success">
              <s-text>
                {savedCount} image{savedCount !== 1 ? "s" : ""} added to product gallery!
              </s-text>
            </s-banner>

            <s-text type="strong">Generated Views</s-text>
            <s-stack direction="inline" gap="small">
              {generatedImages.map((url, i) => (
                <s-stack key={url} direction="block" gap="extraSmall" align="center">
                  <s-thumbnail
                    src={url}
                    alt={LABELS[i] || `View ${i + 1}`}
                    size="base"
                  />
                  <s-badge tone="info">{LABELS[i] || `View ${i + 1}`}</s-badge>
                </s-stack>
              ))}
            </s-stack>
          </s-stack>
        )}

      </s-stack>

      {/* Primary: Generate / Generating… / Generate Again */}
      <s-button
        slot="primary-action"
        onClick={status === "success" ? handleReset : handleGenerate}
        disabled={images.length === 0 || status === "loading"}
        variant="primary"
      >
        {status === "loading"
          ? "Generating…"
          : status === "success"
          ? "Generate Again"
          : "Generate Views"}
      </s-button>

      {/* Secondary: Cancel closes modal | Done refreshes page then closes */}
    </s-admin-action>
  );   
}
  