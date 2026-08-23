package com.siddharth.vaelen.hud

/**
 * The head, as coordinates, in a 200x260 space that scales to whatever size the HUD is
 * drawn at.
 *
 * Ported from the TypeScript version, where the shape was tuned against a rendered preview
 * rather than guessed at. Keeping the same numbers means the face that was actually looked
 * at is the face that ships.
 */
object Geometry {

    const val VIEW_WIDTH = 200f
    const val VIEW_HEIGHT = 260f

    /**
     * The mesh dome. Stops at the brow: carried down over the eyes, nose and mouth the grid
     * stops reading as a skull and starts reading as a net thrown over a face.
     */
    const val DOME_CX = 100f
    const val DOME_CY = 74f
    const val DOME_RX = 45f
    const val DOME_RY = 58f
    const val DOME_RINGS = 7
    const val DOME_SEGMENTS = 13
    const val DOME_LAT_FROM = -0.96f
    const val DOME_LAT_TO = 0.0f

    const val EYE_Y = 92f
    const val EYE_LEFT_X = 79f
    const val EYE_RIGHT_X = 121f
    const val EYE_RX = 4.2f
    const val EYE_RY = 2.6f

    const val MOUTH_CX = 100f
    const val MOUTH_Y = 133f

    /** Skull, temples, cheekbones, then a real jaw taper — without it the shape is an egg. */
    const val HEAD = "M100 16 C71 16 51 39 51 72 C51 90 54 101 60 111 " +
        "C68 128 84 148 100 148 C116 148 132 128 140 111 " +
        "C146 101 149 90 149 72 C149 39 129 16 100 16 Z"

    /** One continuous line each side: jaw, neck, trapezius, shoulder. Plus a collarbone. */
    val BODY = listOf(
        "M84 141 C84 156 80 166 72 172 C56 179 42 190 32 204",
        "M116 141 C116 156 120 166 128 172 C144 179 158 190 168 204",
        "M72 178 C84 184 116 184 128 178",
    )

    /** Ears. Start and end on the silhouette so they read as attached, not floating. */
    val EARS = listOf(
        "M52 80 C43 79 42 97 53 102",
        "M148 80 C157 79 158 97 147 102",
    )

    /** Brow ridges only. Cheekbone contours were tried and read as a moustache. */
    val BROWS = listOf(
        "M67 82 C75 75 87 75 93 80",
        "M133 82 C125 75 113 75 107 80",
    )

    /** A short bridge and the base. A full-length bridge line reads as a scar. */
    val NOSE = listOf(
        "M100 96 L100 114",
        "M92 118 C96 121 104 121 108 118",
    )

    /** Open-ended arcs. Lips that meet at both ends enclose a shape and read as a gumshield. */
    const val UPPER_LIP = "M88 130 C93 126 97 128 100 129 C103 128 107 126 112 130"
    const val LOWER_LIP = "M89 134 C94 139 106 139 111 134"

    /** Concentric rings at the foot — the platform the head floats above. */
    val BASE_RINGS = listOf(
        66f to 12f,
        50f to 9f,
        34f to 6f,
        19f to 3.5f,
    )
    const val BASE_CX = 100f
    const val BASE_CY = 234f
}
