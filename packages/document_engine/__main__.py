import argparse
from pathlib import Path

from pdfplumber.utils.exceptions import PdfminerException

from . import convert


def main():
    parser = argparse.ArgumentParser(description="Extract digital PDF text into Word.")
    parser.add_argument("command", choices=["convert"])
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    try:
        convert(args.input, args.output)
    except (ValueError, OSError, PdfminerException) as error:
        parser.exit(1, f"Conversion failed: {error}\n")
    print(f"Created {args.output}")


if __name__ == "__main__":
    main()
