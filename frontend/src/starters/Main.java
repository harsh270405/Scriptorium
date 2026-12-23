import java.io.*;
import java.util.*;

public class Main {
    public static void main(String[] args) {
        Scanner in = new Scanner(new BufferedInputStream(System.in));
        int n = in.hasNextInt() ? in.nextInt() : 0;
        long[] a = new long[n];
        for (int i = 0; i < n; i++) a[i] = in.nextLong();

        System.out.println(Arrays.stream(a).sum());
    }
}
