import sys, types, unittest
sys.modules.setdefault("boto3", types.SimpleNamespace(client=lambda *_: None))  # Lambda ships boto3; tests need none
import lab_status as m


class T(unittest.TestCase):
    def test_refuses_other_labs_and_extra_fields(self):
        self.assertIn("error", m.handler({"lab": "other"}, None))
        self.assertIn("error", m.handler({"lab": "worker1", "x": 1}, None))
        self.assertIn("error", m.handler([], None))

    def test_unreadable_sources_are_not_checked_not_zero(self):
        out = m.handler({"lab": "worker1"}, None)
        self.assertEqual((out["stack"], out["servers"]), ("not checked", "not checked"))


if __name__ == "__main__":
    unittest.main()
