#!/usr/bin/perl
# Tiny local development server: static files, plus POST /save?f=<name> into review/ (used by the test harness).
# Usage: perl tools/server.pl [port]    Listens on 127.0.0.1 only.
use strict; use warnings; use IO::Socket::INET; use File::Basename; use Cwd 'abs_path';
my $port = $ARGV[0] || 8922; my $root = abs_path(dirname(__FILE__) . '/..');
my %T = (html => 'text/html; charset=utf-8', js => 'text/javascript; charset=utf-8', json => 'application/json', css => 'text/css', png => 'image/png', jpg => 'image/jpeg', md => 'text/plain; charset=utf-8', glb => 'model/gltf-binary');
my $s = IO::Socket::INET->new(LocalAddr => '127.0.0.1', LocalPort => $port, Listen => 64, ReuseAddr => 1, Proto => 'tcp') or die "port $port: $!";
$SIG{PIPE} = 'IGNORE'; $| = 1; print "http://localhost:$port\n";
while (my $c = $s->accept) {
  binmode $c; $c->autoflush(1);
  eval {
    local $SIG{ALRM} = sub { die "timeout\n" }; alarm 20;
    my $l = <$c>; die "empty\n" unless defined $l; my ($m, $u) = split / /, $l; my $len = 0;
    while (my $h = <$c>) { last if $h =~ /^\r?\n$/; $len = $1 if $h =~ /^content-length:\s*(\d+)/i; }
    my ($p, $q) = split /\?/, ($u // '/'), 2; $p =~ s/%([0-9a-f]{2})/chr hex $1/gie; my ($code, $type, $body) = (404, 'text/plain', 'not found');
    if ($m eq 'POST' && $p eq '/save' && ($q // '') =~ /^f=([\w.-]+)$/ && $1 !~ /^\./) {
      my $f = $1; my $b = ''; while (length($b) < $len) { my $r = read($c, $b, $len - length($b), length $b); last unless $r; }
      mkdir "$root/review"; open my $o, '>', "$root/review/$f" or die; binmode $o; print $o $b; close $o; ($code, $body) = (200, "saved $len");
    } elsif ($m eq 'GET' && $p !~ /\.\./) {
      $p = '/index.html' if $p eq '/'; my $f = $root . $p;
      if (-f $f) { open my $i, '<', $f or die; binmode $i; local $/; $body = <$i>; $code = 200; $type = $T{lc(($f =~ /\.(\w+)$/)[0] // '')} || 'application/octet-stream'; }
    }
    print $c "HTTP/1.1 $code X\r\nContent-Type: $type\r\nContent-Length: " . length($body) . "\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n"; print $c $body;
  }; alarm 0; close $c;
}
