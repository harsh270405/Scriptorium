use std::io::{self, Read};

fn main() {
    let mut input = String::new();
    io::stdin().read_to_string(&mut input).unwrap();
    let mut data = input.split_ascii_whitespace().map(|x| x.parse::<i64>().unwrap());

    let n = data.next().unwrap_or(0) as usize;
    let a: Vec<i64> = data.take(n).collect();

    println!("{}", a.iter().sum::<i64>());
}
