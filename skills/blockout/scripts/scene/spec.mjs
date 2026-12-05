// The scene format: the shapes and what each takes, and the mannequin's joints and poses. scene.mjs
// checks a scene against it; the page that draws the scene reads the defaults and poses from it.

// size: how many numbers "size" takes, or a default size. fields: the shape's own fields and their
// type (see TYPES in scene.mjs). needs: fields it cannot do without.
export const SHAPES = {
  // Primitives sit on their centre. box [width, height, depth], plane [width, depth] lying flat,
  // sphere [radius], cylinder and cone [radius, height].
  box: { size: 3 },
  plane: { size: 2 },
  sphere: { size: 1 },
  cylinder: { size: 2 },
  cone: { size: 2 },
  // Everything else stands on its position: its floor point.
  wall: { fields: { from: 'point', to: 'point', height: 'length', thick: 'length', openings: 'openings' }, needs: ['from', 'to', 'height'] },
  stairs: { size: 3, fields: { steps: 'count' } },
  ceiling: { size: 2, fields: { thick: 'length', recess: 'recess' } },
  extrude: { fields: { points: 'outline', height: 'length' }, needs: ['points', 'height'] },
  counter: { size: 3, default: [2, 1, 0.6] },
  table: { size: 3, default: [1.2, 0.75, 0.8] },
  chair: { size: 3, default: [0.45, 0.9, 0.5] },
  shelves: { size: 3, default: [1, 2, 0.4], fields: { boards: 'count' } },
  mannequin: { fields: { height: 'length', pose: 'pose', joints: 'joints' } },
  // Devices with a screen on their front (+z): a real app screen can be laid on it. A phone held in
  // a mannequin's right hand names it in "hand" and sits in the hand, its position and rotation then
  // an offset from there. A laptop stands on its base middle, open "open" degrees, facing +z.
  phone: { size: 3, default: [0.072, 0.152, 0.008], fields: { hand: 'id' } },
  laptop: { size: 3, default: [0.31, 0.21, 0.22], fields: { open: 'angle' } },
  // A bulb hangs on its cord: its position is the bulb itself. It lights the scene.
  bulb: { fields: { cord: 'length', power: 'positive', radius: 'length' } },
}

// Shapes drawn plain grey unless "checker": true: the checker is for surfaces that show scale.
export const PLAIN = new Set(['mannequin', 'bulb'])
// Shapes that are the room itself; the SVG layers them first.
export const ARCHITECTURE = new Set(['plane', 'wall', 'ceiling'])
// Shapes that people stand at, sit on or fill: like the room, they read when someone is in front.
export const FURNITURE = new Set(['counter', 'table', 'chair', 'shelves', 'stairs'])
// Shapes that are the image's subject: every label keeps off them where it can, their own included.
export const SUBJECTS = new Set(['mannequin'])
// Shapes with a screen face, by the size of that face in metres from the shape's size: [width, height].
export const SCREENS = {
  phone: ([width, height]) => [width - 0.006, height - 0.014],
  laptop: ([width, lid]) => [width - 0.02, lid - 0.022],
}

// Each joint and how many angles it takes, in degrees. waist and neck: [bend forward, turn left,
// lean left]. Shoulders and hips: [forward, out, twist inward]. Elbows, knees, wrists and ankles:
// a bend.
export const JOINTS = {
  'waist': 3,
  'neck': 3,
  'left-shoulder': 3,
  'right-shoulder': 3,
  'left-elbow': 1,
  'right-elbow': 1,
  'left-wrist': 1,
  'right-wrist': 1,
  'left-hip': 3,
  'right-hip': 3,
  'left-knee': 1,
  'right-knee': 1,
  'left-ankle': 1,
  'right-ankle': 1,
}

// Named poses. A scene's "joints" override single joints of the pose. phone puts a phone in the
// right hand.
export const POSES = {
  'standing': { joints: { 'left-shoulder': [2, 8], 'right-shoulder': [2, 8], 'left-elbow': 8, 'right-elbow': 8 } },
  'arms-out': { joints: { 'left-shoulder': [0, 75], 'right-shoulder': [0, 75], 'left-elbow': 6, 'right-elbow': 6 } },
  'walking': {
    joints: {
      'waist': [3, 4],
      'left-hip': [24, 2],
      'right-hip': [-16, 2],
      'left-knee': 8,
      'right-knee': 32,
      'right-ankle': -12,
      'left-shoulder': [-22, 7],
      'right-shoulder': [26, 7],
      'left-elbow': 14,
      'right-elbow': 34,
    },
  },
  'sitting': {
    joints: {
      'waist': [6, 0],
      'left-hip': [90, 6],
      'right-hip': [90, 6],
      'left-knee': 90,
      'right-knee': 90,
      'left-shoulder': [28, 6],
      'right-shoulder': [28, 6],
      'left-elbow': 58,
      'right-elbow': 58,
    },
  },
  // Bent at the waist with both hands on a counter about 0.35 m in front.
  'leaning': {
    joints: {
      'waist': [22, 0],
      'neck': [-14, 0],
      'left-shoulder': [58, 10],
      'right-shoulder': [58, 10],
      'left-elbow': 12,
      'right-elbow': 12,
      'left-wrist': -50,
      'right-wrist': -50,
      'right-hip': [-6, 4],
      'left-knee': 4,
    },
  },
  // Looking down at a phone held in front of the chest with the right hand.
  'phone': {
    phone: true,
    joints: {
      'neck': [24, 0],
      'left-shoulder': [2, 8],
      'left-elbow': 10,
      'right-shoulder': [28, -6, 28],
      'right-elbow': 104,
      'right-wrist': 10,
    },
  },
}
