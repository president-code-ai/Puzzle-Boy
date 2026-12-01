# 画像素材

「潮の渡り火」の制作記録を参考に、固定の背景と動くキャラクターを分けて制作しました。以下は Codex の組み込み imagegen で使った生成プロンプトです。

## grove.jpg

背景画像を 1440 × 960 ピクセルの JPEG（品質 86）に変換しました。盤面の外側に置き、上下を暗くして操作ラベルの視認性を確保しています。

```text
Use case: stylized-concept. Create a single production raster background for an original browser grid puzzle, a premium handcrafted miniature woodland ruin seen almost directly from overhead. Wide landscape 3:2 composition. Quiet, dark teal reflecting pool and shadowed wet slate across the central 65 percent, where a real interactive game board will be composited later. Keep this central region dark, low contrast and largely empty, with only subtle water ripples. Give the outer edges and especially corners dimensional depth with clusters of mossy slate outcrops, fern fronds, tiny amber luminous mushrooms, and twisted roots over water. A few realistic reflections from warm lantern-like fireflies, broad soft light from the upper left, vivid teal shadows. Restrained rich color and tactile handcrafted detail, atmospheric light, orthographic overhead diorama, premium indie game art. Edge foliage should still be visible when cropped to a tall phone window centered on the image, particularly along upper and lower edges around center x. No game board, no tiles or playable geometry in the center, no UI, lettering, symbols, frame, people or characters. Entirely original artwork, no existing game assets or locations.
```

## lantern-spirits.png

生成された透過画像を4分割し、各区画で透明な余白を詰め、足元を揃えて 192 × 192 ピクセルずつ配置しました。順序は左上から琥珀、葉、きのこ、四角の器です。透明な PNG のまま、Canvas が操作対象に合わせて該当する区画を描きます。

```text
Use case: stylized-concept. Generate one original raster sprite atlas for a handcrafted woodland ruin grid puzzle. Square image, truly transparent background. Exact 2 by 2 layout: four separate tiny forest lantern spirits, centered at 25%/25%, 75%/25%, 25%/75%, 75%/75%, each completely within its quadrant with generous empty gutters and comparable height, with feet on comparable baselines. Front view from a little above so the head cap and face read together. Top-left: warm honey-amber round ceramic lantern spirit with a gold handle arc and tiny dark boots. Top-right: sage green triangular leaf-cloaked ceramic spirit with a curled leaf hood. Bottom-left: lavender oval ceramic spirit with a broad mushroom-cap hood and a pale scarf. Bottom-right: warm reddish-copper squat square-body lantern spirit with a large top knob and tiny boots. All four have two prominent dark eyes, a light face panel and an immediately readable body silhouette at 18 pixels high. Use broad material shapes with controlled glaze highlights, subtle bevels, upper-left warm key light and dark teal ambient shadow, charming premium stop-motion miniature figures. No objects beyond these four original sprites, no shadow outside subjects, no text, no border, no outlines around atlas cells, no copy of existing game characters.
```
