## Google Nano Banana 2.1 Developer — Edit

_(Cut down to its Pricing section for the test.)_

## 💰 Pricing

Each request is billed for the output image at its resolution, plus a small fee for each input image in `reference_images` and a flat fee for each search grounding option you enable. Aspect ratio, thinking level, media resolution, sampling settings and seed do not affect the price.

### Unit Prices

| SKU | Description | Unit Price |
| --- | --- | --- |
| `sku_1k` | 1k output image | **$0.05** per image |
| `sku_2k` | 2k output image | **$0.075** per image |
| `sku_4k` | 4k output image | **$0.14** per image |
| `sku_input_image` | Input image in `reference_images` | **$0.00168** per image |
| `sku_web_search` | Google Web Search grounding | **$0.014** per request, when enabled |
| `sku_image_search` | Google Image Search grounding | **$0.014** per request, when enabled |

### Pricing Formula

```
cost = (resolution == "2k" ? sku_2k : (resolution == "4k" ? sku_4k : sku_1k)) * num_images
     + (enable_web_search ? sku_web_search : 0)
     + (enable_image_search ? sku_image_search : 0)
     + sku_input_image * len(reference_images)
```

- **Resolution charge**: `resolution` selects the per-image price: `2k` costs $0.075, `4k` costs $0.14, and `1k` (the default) costs $0.05.
- **Number of images**: `num_images` is not an input on this endpoint, so it keeps its default value of `1`. Each request is billed for exactly one output image.
- **Input images**: Each image in `reference_images` adds $0.00168. With the allowed 1–14 images, this adds between $0.00168 and $0.02352 per request.
- **Web search**: A flat $0.014 is added once per request when `enable_web_search` is `true`.
- **Image search**: A flat $0.014 is added once per request when `enable_image_search` is `true`. You can enable both search options together.

### Examples

| Resolution | Input Images | Web Search | Image Search | Calculation | Total |
| --- | --- | --- | --- | --- | --- |
| 1k | 1 | Off | Off | $0.05 + 1 × $0.00168 | **$0.05168** |
| 1k | 3 | Off | Off | $0.05 + 3 × $0.00168 | **$0.05504** |
| 2k | 5 | Off | Off | $0.075 + 5 × $0.00168 | **$0.0834** |
| 2k | 4 | On | Off | $0.075 + 4 × $0.00168 + $0.014 | **$0.09572** |
| 4k | 14 | Off | Off | $0.14 + 14 × $0.00168 | **$0.16352** |
| 4k | 14 | On | On | $0.14 + 14 × $0.00168 + $0.014 + $0.014 | **$0.19152** |

## 💡 Best Use Cases
