"""These run real sandbox containers, so run them where Docker is available:

    docker compose exec execution_worker python manage.py test
"""
import json
from unittest.mock import patch

from django.test import SimpleTestCase

from .tasks import MAX_OUTPUT_BYTES, execute_code

SUM_PROGRAMS = {
    "python": "print(sum(map(int, input().split())))",
    "javascript": "console.log(require('fs').readFileSync(0,'utf8').trim().split(' ').reduce((a,b)=>a+ +b,0))",
    "cpp": "#include <iostream>\nint main(){int a,b;std::cin>>a>>b;std::cout<<a+b<<std::endl;}",
    "java": "public class Main{public static void main(String[] x){var s=new java.util.Scanner(System.in);System.out.println(s.nextInt()+s.nextInt());}}",
}


class ExecuteTests(SimpleTestCase):
    def test_every_language_reads_input(self):
        for language, code in SUM_PROGRAMS.items():
            with self.subTest(language):
                self.assertEqual(
                    execute_code(language, code, "2 3"), {"status": "success", "output": "5"})

    def test_compile_errors(self):
        for language in ("cpp", "java"):
            with self.subTest(language):
                result = execute_code(language, "nonsense", "")
                self.assertEqual(result["status"], "error")
                self.assertIn("Compilation failed.", result["output"])

    def test_runtime_error_keeps_output(self):
        result = execute_code("python", "print('before')\nraise SystemExit(3)", "")
        self.assertEqual(result, {"status": "error", "output": "before\n[Exited with code 3]"})

    def test_infinite_loop_is_stopped(self):
        result = execute_code("python", "print('hi', flush=True)\nwhile True: pass", "")
        self.assertIn("hi", result["output"])
        self.assertIn("time limit", result["output"])

    def test_unlimited_output_is_stopped(self):
        result = execute_code("python", "while True: print('x' * 1000)", "")
        self.assertIn("truncated", result["output"])
        self.assertLess(len(result["output"]), MAX_OUTPUT_BYTES + 200)

    def test_missing_input_does_not_hang(self):
        self.assertIn("EOFError", execute_code("python", "input()", "")["output"])


class SubmitTests(SimpleTestCase):
    def post(self, **data):
        return self.client.post('/execute/', json.dumps(data), content_type='application/json')

    @patch('runner.views.execute_code.delay')
    def test_validation(self, delay):
        delay.return_value.id = 'job'
        self.assertEqual(self.post(language='cpp', code='x').status_code, 202)
        self.assertEqual(self.post(language='go', code='x').status_code, 400)
        self.assertEqual(self.post(language='cpp', code=' ').status_code, 400)
        self.assertEqual(self.post(language='cpp', code='x' * 200_001).status_code, 413)
