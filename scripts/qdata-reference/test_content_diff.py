import importlib.util
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location('content_diff', Path(__file__).with_name('content-diff.py'))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class ContentDiffTest(unittest.TestCase):
    def test_prefix_change_and_exact_suffix(self):
        self.assertEqual(module.compare_content(b'old\nbody\n', b'new\nbody\n'), ('prefix-only', '1', '1', '1'))

    def test_change_after_prefix_is_not_misclassified(self):
        common = b'unchanged\n' * 40
        self.assertEqual(module.compare_content(common + b'a\nend\n', common + b'b\nend\n')[0], 'other-text')

    def test_binary_is_not_classified_as_text(self):
        self.assertEqual(module.compare_content(b'\x00a', b'\x00b')[0], 'binary-modified')


if __name__ == '__main__':
    unittest.main()
