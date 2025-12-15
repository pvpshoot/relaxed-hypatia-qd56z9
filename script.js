var noise = new SimplexNoise();
var context = null; // reused AudioContext so we can resume on user gesture

const TARGET_WIDTH = 1920;
const TARGET_HEIGHT = 1080;
const TARGET_ASPECT = TARGET_WIDTH / TARGET_HEIGHT;

const deformationAmplification = 3;
const sizeAmplification = 1;
const noiseAmplification = 5;
const wireframe = true;
const SPHERE_OFFSET_X = 30; // shift to the right (scene units)
const SPHERE_OFFSET_Y = 10; // shift upward (scene units)
const COLOR_TOP = new THREE.Color(0x7700ff);
const COLOR_BOTTOM = new THREE.Color(0x00ffff);
const GRADIENT_DIR = new THREE.Vector3(
  Math.cos(Math.PI / 6),
  Math.sin(Math.PI / 6),
  0
).normalize(); // 8→2 o'clock (bottom-left to top-right, shallower slope)

var vizInit = function () {
  var audio = document.getElementById("audio");
  var DEFAULT_AUDIO = "./audio_2025-12-15_16-22-31.ogg";
  audio.src = DEFAULT_AUDIO;
  audio.loop = true;
  audio.autoplay = true;
  audio.load();

  function startPlayback() {
    audio.play().catch(function () {
      /* autoplay blocked, will retry on gesture */
    });
    if (context && context.state === "suspended") {
      context.resume();
    }
  }

  audio.addEventListener("canplay", startPlayback, { once: true });
  window.addEventListener(
    "click",
    function () {
      startPlayback();
    },
    { once: true }
  );
  window.addEventListener(
    "touchstart",
    function () {
      startPlayback();
    },
    { once: true }
  );

  play();

  function play() {
    context = new AudioContext();
    var src = context.createMediaElementSource(audio);
    var analyser = context.createAnalyser();
    src.connect(analyser);
    analyser.connect(context.destination);
    analyser.fftSize = 512;
    var bufferLength = analyser.frequencyBinCount;
    var dataArray = new Uint8Array(bufferLength);
    var scene = new THREE.Scene();
    var group = new THREE.Group();
    var camera = new THREE.PerspectiveCamera(45, TARGET_ASPECT, 0.1, 1000);
    camera.position.set(0, 0, 100);
    camera.lookAt(scene.position);
    scene.add(camera);

    var renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    renderer.setSize(TARGET_WIDTH, TARGET_HEIGHT, false);
    renderer.domElement.style.width = `${TARGET_WIDTH}px`;
    renderer.domElement.style.height = `${TARGET_HEIGHT}px`;

    function createCircleTexture() {
      var size = 128;
      var canvas = document.createElement("canvas");
      canvas.width = canvas.height = size;
      var ctx = canvas.getContext("2d");
      var gradient = ctx.createRadialGradient(
        size / 2,
        size / 2,
        0,
        size / 2,
        size / 2,
        size / 2
      );
      gradient.addColorStop(0, "rgba(255,255,255,1)");
      gradient.addColorStop(0.5, "rgba(255,255,255,0.35)");
      gradient.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, size, size);
      var texture = new THREE.CanvasTexture(canvas);
      texture.needsUpdate = true;
      return texture;
    }

    var pointSprite = createCircleTexture();

    var icosahedronGeometry = new THREE.IcosahedronGeometry(15, 4);
    var radius = icosahedronGeometry.parameters.radius;
    var minProj = -radius;
    var maxProj = radius;
    icosahedronGeometry.colors = icosahedronGeometry.vertices.map(function (v) {
      var proj = v.dot(GRADIENT_DIR);
      var t = THREE.Math.clamp((proj - minProj) / (maxProj - minProj), 0, 1);
      return COLOR_BOTTOM.clone().lerp(COLOR_TOP, t);
    });

    var pointsMaterial = new THREE.PointsMaterial({
      size: 1,
      vertexColors: THREE.VertexColors,
      transparent: true,
      opacity: 0.95,
      sizeAttenuation: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      map: pointSprite,
      alphaTest: 0.1,
    });

    var glowMaterial = new THREE.PointsMaterial({
      size: 2.6,
      vertexColors: THREE.VertexColors,
      transparent: true,
      opacity: 0.35,
      sizeAttenuation: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      map: pointSprite,
      alphaTest: 0.05,
    });

    var ball = new THREE.Points(icosahedronGeometry, pointsMaterial);
    var glow = new THREE.Points(icosahedronGeometry, glowMaterial);
    ball.position.set(0, 0, 0);
    glow.position.copy(ball.position);
    group.add(ball);
    group.add(glow);
    group.position.set(SPHERE_OFFSET_X, SPHERE_OFFSET_Y, 0);

    var ambientLight = new THREE.AmbientLight("7700ff");
    scene.add(ambientLight);

    var spotLight = new THREE.SpotLight(0xffffff);
    spotLight.intensity = 0.9;
    spotLight.position.set(-10, 40, 20);
    spotLight.lookAt(ball);
    spotLight.castShadow = false;
    scene.add(spotLight);

    scene.add(group);

    document.getElementById("out").appendChild(renderer.domElement);

    render();

    function render() {
      analyser.getByteFrequencyData(dataArray);

      var lowerHalfArray = dataArray.slice(0, dataArray.length / 2 - 1);
      var upperHalfArray = dataArray.slice(
        dataArray.length / 2 - 1,
        dataArray.length - 1
      );

      var overallAvg = avg(dataArray);
      var lowerMax = max(lowerHalfArray);
      var lowerAvg = avg(lowerHalfArray);
      var upperMax = max(upperHalfArray);
      var upperAvg = avg(upperHalfArray);

      var lowerMaxFr = lowerMax / lowerHalfArray.length;
      var lowerAvgFr = lowerAvg / lowerHalfArray.length;
      var upperMaxFr = upperMax / upperHalfArray.length;
      var upperAvgFr = upperAvg / upperHalfArray.length;

      // makeRoughGround(plane, modulate(upperAvgFr, 0, 1, 0.5, 4));
      // makeRoughGround(plane2, modulate(lowerMaxFr, 0, 1, 0.5, 4));

      makeRoughBall(
        ball,
        modulate(Math.pow(lowerMaxFr, 1.5), 0, 1, 0, sizeAmplification),
        modulate(upperAvgFr, 0, 2, 0, deformationAmplification)
      );

      group.rotation.y += 0.001;
      renderer.render(scene, camera);
      requestAnimationFrame(render);
    }

    function makeRoughBall(mesh, bassFr, treFr) {
      mesh.geometry.vertices.forEach(function (vertex, i) {
        var offset = mesh.geometry.parameters.radius;
        var time = window.performance.now();
        vertex.normalize();
        var rf = 0.00002;
        var distance =
          offset +
          bassFr +
          noise.noise3D(
            vertex.x + time * rf,
            vertex.y + time * rf,
            vertex.z + time * rf
          ) *
            noiseAmplification *
            treFr;
        vertex.multiplyScalar(distance);
      });
      mesh.geometry.verticesNeedUpdate = true;
    }

    function makeRoughGround(mesh, distortionFr) {
      mesh.geometry.vertices.forEach(function (vertex, i) {
        var amp = 2;
        var time = Date.now();
        var distance =
          (noise.noise2D(vertex.x + time * 0.0003, vertex.y + time * 0.0001) +
            0) *
          distortionFr *
          amp;
        vertex.z = distance;
      });
      mesh.geometry.verticesNeedUpdate = true;
      mesh.geometry.normalsNeedUpdate = true;
      mesh.geometry.computeVertexNormals();
      mesh.geometry.computeFaceNormals();
    }

    setTimeout(() => {

      audio.play();
    }, 2000)
  }
};

window.onload = vizInit();

document.body.addEventListener("touchend", function (ev) {
  context.resume();
});

function fractionate(val, minVal, maxVal) {
  return (val - minVal) / (maxVal - minVal);
}

function modulate(val, minVal, maxVal, outMin, outMax) {
  var fr = fractionate(val, minVal, maxVal);
  var delta = outMax - outMin;
  return outMin + fr * delta;
}

function avg(arr) {
  var total = arr.reduce(function (sum, b) {
    return sum + b;
  });
  return total / arr.length;
}

function max(arr) {
  return arr.reduce(function (a, b) {
    return Math.max(a, b);
  });
}
