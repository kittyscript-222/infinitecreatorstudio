"""Run with the OpenCV 4.11 classifier path to regenerate the local model."""
from pathlib import Path
import hashlib
import json
import sys
import xml.etree.ElementTree as ET

url = "https://raw.githubusercontent.com/opencv/opencv/4.11.0/data/haarcascades/haarcascade_frontalface_default.xml"
data = Path(sys.argv[1]).read_bytes()
if hashlib.sha256(data).hexdigest() != "0f7d4527844eb514d4a4948e822da90fbb16a34a0bbbbc6adc6498747a5aafb0":
    sys.exit("Unexpected model. Download " + url)
license_text = data.decode().split("<!--")[1].split("-->")[0]
Path("public/licenses/opencv.txt").write_text(url + "\n" + license_text.strip() + "\n")
model = ET.fromstring(data).find("cascade")
features = model.find("features")
stages = []
for stage in model.find("stages"):
    values = [float(stage.findtext("stageThreshold"))]
    for node in stage.find("weakClassifiers"):
        left, right, index, threshold = node.findtext("internalNodes").split()
        assert (left, right) == ("0", "-1")
        rects = features[int(index)].find("rects")
        values += [float(threshold), *map(float, node.findtext("leafValues").split()), len(rects)]
        for rect in rects:
            values.extend(int(float(value)) for value in rect.text.split())
    stages.append(values)
Path("lib/face-cascade.json").write_text(json.dumps(stages, separators=(",", ":")) + "\n")
