from svi_config import SVIConfig, TransformOutputs, build_headings
from svi_pipeline import process_geojson


config = SVIConfig(
    input_geojson="FULL ANALISIS/Spatial Datasets/Jogja/PT_Random.geojson",
    output_dir="FULL ANALISIS/Output Jogja",
    zoom=3,
    view_width=512,
    view_height=1024,
    hfov=30,
    vfov=75,
    headings=build_headings(30),
    search_radii=[0, 50, 100, 200, 500, 1000],
)

outputs = TransformOutputs(
    save_panorama=False,
    save_flat360=True,
    save_bird_eye=False,
    save_perspectives=False,
)

print("Membaca GeoJSON...")
process_geojson(config, outputs)
