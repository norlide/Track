package com.example.gymtracker

import android.content.Context
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Rule
import org.junit.Test

/** La bulle du minuteur reste utilisable sans bloquer l'écran qu'elle survole (#134). */
class TimerBubbleTest {
    @get:Rule val compose = createComposeRule()
    private val context get() = InstrumentationRegistry.getInstrumentation().targetContext
    private val prefs get() = context.getSharedPreferences("timer_bubble_test", Context.MODE_PRIVATE)
    private var opened = 0
    private var pressedBelow = 0

    @Before fun setUp() {
        prefs.edit().clear().commit()
    }

    @After fun cleanup() {
        compose.runOnUiThread { TimerManager.resetTimer(context) }
        prefs.edit().clear().commit()
    }

    /** Même disposition que GymApp : l'écran dessous, la bulle par-dessus (en bas à gauche par défaut). */
    private fun showBubble() {
        compose.runOnUiThread { TimerManager.setTimer(context, 180) }
        compose.setContent {
            MaterialTheme {
                Box(Modifier.fillMaxSize()) {
                    Button(onClick = { pressedBelow++ }, modifier = Modifier.align(Alignment.Center)) { Text("Dessous") }
                    DraggableTimerBubble(
                        currentScreen = MainTab.Home,
                        timerRemaining = TimerManager.timerRemaining.intValue,
                        timerTotal = TimerManager.timerTotal.intValue,
                        isTimerRunning = TimerManager.isTimerRunning.value,
                        prefs = prefs,
                        onOpenTimer = { opened++ }
                    )
                }
            }
        }
    }

    private fun bubble() = compose.onNodeWithContentDescription("Minuteur de repos", substring = true)

    @Test fun screenBelowTheBubbleStillReceivesTouches() {
        showBubble()
        bubble().assertIsDisplayed()
        compose.onNodeWithText("Dessous").performTouchInput { click() }
        compose.runOnIdle {
            assertEquals(1, pressedBelow)
            assertEquals(0, opened)
        }
    }

    @Test fun tapOpensTheTimer() {
        showBubble()
        bubble().performTouchInput { click(Offset(20f, centerY)) }
        compose.runOnIdle { assertEquals(1, opened) }
    }

    @Test fun longPressThenDragMovesTheBubbleWithTheFinger() {
        showBubble()
        val before = bubble().fetchSemanticsNode().positionInRoot
        bubble().performTouchInput { down(Offset(20f, centerY)) }
        compose.mainClock.advanceTimeBy(700)
        // Une image par déplacement, comme sous un vrai doigt : la bulle bouge entre deux événements.
        repeat(4) {
            bubble().performTouchInput { moveBy(Offset(10f, -50f)) }
            compose.waitForIdle()
        }
        bubble().performTouchInput { up() }
        compose.waitForIdle()
        val after = bubble().fetchSemanticsNode().positionInRoot
        assertEquals(before.x + 40f, after.x, 2f)
        assertEquals(before.y - 200f, after.y, 2f)
        assertTrue(prefs.getFloat("timer_bubble_y", 1f) < 1f)
        assertEquals(0, opened)
    }

    @Test fun stopButtonStopsTheTimerWithoutOpeningIt() {
        showBubble()
        compose.onNodeWithContentDescription("Arrêter le minuteur").performTouchInput { click() }
        compose.waitForIdle()
        bubble().assertDoesNotExist()
        assertEquals(0, opened)
    }
}
