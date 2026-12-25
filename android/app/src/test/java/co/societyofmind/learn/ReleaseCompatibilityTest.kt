package co.societyofmind.learn

import org.junit.Assert.*
import org.junit.Test

class ReleaseCompatibilityTest {
    @Test fun exactMinimumAndUpgrade() {
        val p=ReleaseCompatibility.Minimum(7,12,15)
        assertTrue(p.required(11))
        assertFalse(p.required(12))
        assertFalse(p.required(16))
        assertEquals(p,p.advance(p))
        assertEquals(ReleaseCompatibility.Minimum(8,13,16),p.advance(ReleaseCompatibility.Minimum(8,13,16)))
    }
    @Test fun rejectsRollbackAndConflictingSequence() {
        val p=ReleaseCompatibility.Minimum(7,12,15)
        assertTrue(runCatching { p.advance(ReleaseCompatibility.Minimum(6,13,16)) }.isFailure)
        assertTrue(runCatching { p.advance(ReleaseCompatibility.Minimum(8,11,16)) }.isFailure)
        assertTrue(runCatching { p.advance(ReleaseCompatibility.Minimum(7,12,16)) }.isFailure)
        assertTrue(runCatching { ReleaseCompatibility.Minimum(1,12,11) }.isFailure)
        assertTrue(runCatching { ReleaseCompatibility.Minimum(0,12,15) }.isFailure)
    }
}
