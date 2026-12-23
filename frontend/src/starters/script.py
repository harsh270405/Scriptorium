import sys


def main():
    data = list(map(int, sys.stdin.read().split()))
    n = data[0] if data else 0
    a = data[1:n + 1]

    print(sum(a))


main()
