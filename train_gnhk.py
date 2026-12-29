from ultralytics import YOLO
m = YOLO("yolo11n.pt")  # transfer learning from COCO-pretrained weights
m.train(data="data/gnhk-yolo/data.yaml", epochs=35, imgsz=640, batch=8,
        device="cpu", workers=2, project="runs", name="gnhk-lines",
        exist_ok=True, patience=15, seed=42,
        # phone-photo augmentation; no flips (text direction matters)
        degrees=5, translate=0.05, scale=0.25, perspective=0.0005,
        hsv_h=0.01, hsv_s=0.4, hsv_v=0.4, fliplr=0.0, flipud=0.0,
        mosaic=0.0, erasing=0.1, plots=False, verbose=True)
print("DONE")
