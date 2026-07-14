import { json } from "@remix-run/node";
import { authenticate } from "../shopify.server";

export async function action({ request }) {

  const { admin } = await authenticate.admin(request);

  const { productId } = await request.json();

  if (!productId) {
    return json({
      success: false,
      message: "Product ID missing"
    });
  }

  /*
   * Get Product Featured Image
   */
  const graphqlResponse = await admin.graphql(
    `#graphql
      query Product($id: ID!) {
        product(id: $id) {
          id
          title

          featuredMedia {

            preview {

              image {

                url

              }

            }

          }

        }
      }
    `,
    {
      variables: {
        id: productId,
      },
    },
  );

  const graphqlJson = await graphqlResponse.json();

  const product = graphqlJson.data.product;

  if (!product) {

    return json({

      success: false,

      message: "Product not found"

    });

  }

  const imageUrl =
    product.featuredMedia?.preview?.image?.url;

  if (!imageUrl) {

    return json({

      success: false,

      message: "No featured image found"

    });

  }

  /*
   * Download image
   */

  const imageResponse = await fetch(imageUrl);

  const arrayBuffer = await imageResponse.arrayBuffer();

  const base64 = Buffer.from(arrayBuffer).toString("base64");

  /*
   * Call your AI API
   */

  const aiResponse = await fetch(
    "https://deepskyblue.hostingersite.com/api/generate.php",
    {
      method: "POST",

      headers: {
        "Content-Type": "application/json",
      },

      body: JSON.stringify({

        image: base64,

        product_id: product.id,

      }),

    },
  );

  const aiJson = await aiResponse.json();

  return json({

    success: aiJson.success,

    images: aiJson.images,

    product,

  });

}