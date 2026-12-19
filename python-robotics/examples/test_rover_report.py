from io import StringIO
import unittest

from rover_report import format_report, read_samples, summarize


class RoverReportTest(unittest.TestCase):
    def test_valid_rows_and_deterministic_report_order(self):
        samples = read_samples(StringIO("sensor,range_cm\nleft,70\nfront,120\nfront,80\n"))
        self.assertEqual(summarize(samples), {"left": (1, 70), "front": (2, 200)})
        self.assertEqual(
            format_report(summarize(samples)),
            "front: 2 samples, mean 100.0 cm\nleft: 1 samples, mean 70.0 cm",
        )

    def test_header_only_is_empty(self):
        self.assertEqual(format_report(summarize(read_samples(StringIO("sensor,range_cm\n")))), "No samples.")

    def test_input_must_declare_the_units_in_order(self):
        for source in ("", "sensor,range_m\nfront,1\n", "range_cm,sensor\n120,front\n"):
            with self.subTest(source=source), self.assertRaisesRegex(ValueError, "expected header"):
                read_samples(StringIO(source))

    def test_malformed_rows_fail_the_whole_report(self):
        bad_rows = ("front,nope", "front,1.5", ",20", "front", "front,20,extra", "front,-1", "front,501")
        for row in bad_rows:
            with self.subTest(row=row), self.assertRaisesRegex(ValueError, "line 3:"):
                read_samples(StringIO(f"sensor,range_cm\nfront,120\n{row}\n"))

    def test_boundaries_and_csv_quoting(self):
        samples = read_samples(StringIO('sensor,range_cm\n"front,left",0\nright,500\n'))
        self.assertEqual(samples, [("front,left", 0), ("right", 500)])


if __name__ == "__main__":
    unittest.main()

