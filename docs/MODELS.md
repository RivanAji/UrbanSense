# Models and attribution

Keep this note in the UrbanSense documentation.

## Semantic segmentation (sources of every objective indicator)

- Model: SegFormer pretrained on Cityscapes (19 classes). The bundled ONNX package is
  `segmentation-segformer-b2-cityscapes` (nvidia/segformer-b2-finetuned-cityscapes-1024-1024).
  The study design names SegFormer-B5; swapping in B5 needs a new ONNX export with the same manifest.
- Licence: NVIDIA SegFormer weights; Cityscapes is non-commercial.
- Class share: `P_class = class pixels / valid pixels` (fisheye views count only the sky disc).
- Each sampling point averages the class shares of its four headings (0°, 90°, 180°, 270°) into one
  location value, then derives the indicators from those averaged shares (Macau paper convention).

| Indicator | Formula | Unit |
|---|---|---|
| GVI | P_vegetation (variant GVI+T adds P_terrain) | % |
| SVF | P_sky | % |
| BVI | P_building | % |
| RVI | P_road | % |
| Enclosure (visual proxy) | P_building + P_wall + P_fence + P_pole + P_traffic light + P_traffic sign + P_vegetation | % |
| Visual Walkability (visual proxy) | (P_fence + P_sidewalk) / P_road; missing when P_road = 0 | ratio |
| Visual Entropy | −Σ p_k · log2(p_k) over the 18 reported classes | bits |

Visual Walkability is image-based. It is not pedestrian network accessibility.
Enclosure contains P_vegetation, so it correlates with GVI: check multicollinearity (e.g. VIF) before
using both in one statistical model.

## Perception (scores only)

- Model: ResNet-50 trained on Place Pulse 2.0, one model per dimension (safety, lively, wealthy,
  beautiful, boring, depressing).
- The source reports about 73.7% accuracy, and its annotators are not local (cultural bias).
  Present the scores as model-predicted, not as the perception of local residents.

## Cluster analysis

K-Means on z-scored segmentation indicators, k-means++ seeding with a fixed seed (reruns match).
Points missing any chosen indicator (for example Walkability with no road) are left unclustered.
