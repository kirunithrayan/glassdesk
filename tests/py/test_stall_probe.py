"""Tests for the pure parts of tools/overview-stall-probe.py."""
import importlib.util
import os
import unittest

PATH = os.path.join(os.path.dirname(__file__), '..', '..', 'tools', 'overview-stall-probe.py')
spec = importlib.util.spec_from_file_location('probe', PATH)
probe = importlib.util.module_from_spec(spec)
spec.loader.exec_module(probe)


class StallProbeTest(unittest.TestCase):
    def test_worst_latency_in_window(self):
        samples = [(0.0, 0.002), (0.5, 0.030), (1.0, 0.004), (2.0, 0.090)]
        self.assertAlmostEqual(probe.worst_in_window(samples, 0.0, 1.5), 30.0)
        self.assertAlmostEqual(probe.worst_in_window(samples, 1.5, 3.0), 90.0)

    def test_empty_window_is_zero(self):
        self.assertEqual(probe.worst_in_window([], 0, 1), 0.0)

    def test_summary_medians(self):
        s = probe.summarize([10.0, 30.0, 20.0], [5.0, 7.0])
        self.assertEqual(s['open_median_ms'], 20.0)
        self.assertEqual(s['close_median_ms'], 6.0)
        self.assertEqual(s['open'], [10.0, 30.0, 20.0])

    def test_verdict_within_margin_passes(self):
        on = {'open_median_ms': 14.0, 'close_median_ms': 12.0}
        off = {'open_median_ms': 12.0, 'close_median_ms': 11.5}
        self.assertTrue(probe.verdict(on, off, 3.0))

    def test_verdict_over_margin_fails(self):
        on = {'open_median_ms': 12.0, 'close_median_ms': 16.0}
        off = {'open_median_ms': 12.0, 'close_median_ms': 11.0}
        self.assertFalse(probe.verdict(on, off, 3.0))


if __name__ == '__main__':
    unittest.main()
