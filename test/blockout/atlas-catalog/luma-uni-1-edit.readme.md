# Luma Uni 1 Edit

Luma Uni 1 edit (Luma AI generations API) edits an uploaded source
image according to a text instruction. Generation is asynchronous: submit the
request, then poll for the final image URL.

## Highlights

- **Image editing**: Upload a source image and describe the change you want.
- **Common aspect ratios**: 1:1, 3:4, 4:3, 9:16, 16:9, 9:21, 21:9.
- **Output format**: `jpeg` or `png`.

## Parameters

| Parameter | Required | Description |
| --- | --- | --- |
| `model` | Yes | `luma/uni-1/edit` |
| `image` | Yes | Source image to edit: URL, Base64, or asset reference (`asset://<ASSET_ID>`). |
| `prompt` | Yes | Instruction describing the desired edit. |
| `aspect_ratio` | No | Frame aspect ratio (width:height). Defaults to `16:9`. |
| `output_format` | No | Output image format: `jpeg` or `png`. Defaults to `jpeg`. |

## How To Use

```bash
curl -X POST "https://api.atlascloud.ai/api/v1/model/generateImage" \
  -H "Authorization: Bearer $AIP_API_KEY" \
  -H "Content-Type: application/json" \
  --data-raw '{
    "model": "luma/uni-1/edit",
    "image": "https://static.atlascloud.ai/media/images/example-source.png",
    "prompt": "Make the lighting warm and cinematic, add soft morning haze.",
    "aspect_ratio": "16:9",
    "output_format": "jpeg"
  }'
```

## Notes

- Generation is asynchronous. Poll `/api/v1/model/prediction/{request_id}` for the final image URL.
- `image` accepts a URL, Base64 data, or an `asset://<ASSET_ID>` reference; inputs are resolved to accessible URLs before generation.
- For the higher-quality tier, use `luma/uni-1-max/edit`.
- The output image is transferred to AtlasCloud storage before it is returned.
