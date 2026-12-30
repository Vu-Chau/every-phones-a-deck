package local.phonedeck;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.webkit.CookieManager;
import java.io.IOException;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Turns the PC on, with the signal that network cards know for it (Wake-on-LAN). The PC says which cards
 * it has while it is on, in the cookie "wake". The signal can only turn a PC on, and only reaches the
 * network that the phone is on.
 */
final class PcSwitch {
    private static final Pattern CARDS = Pattern.compile("(?:^|;\\s*)wake=([0-9a-f]{12}(?:-[0-9a-f]{12}){0,3})(?:;|$)");
    private static final int PORT = 9;
    private static final int ROUNDS = 3; // such a signal can get lost, and nobody answers it
    private static final long BETWEEN_MS = 400;

    private final String home;
    private final ConnectivityManager networks;

    PcSwitch(Context context, String home) {
        this.home = home;
        networks = context.getApplicationContext().getSystemService(ConnectivityManager.class);
    }

    /** Whether the PC has said which cards it has. */
    boolean isKnown() {
        return cards(CookieManager.getInstance().getCookie(home)).length > 0;
    }

    /** Sends the signal in the background. Returns false when the phone isn't on a Wi-Fi. */
    boolean turnOn() {
        String[] cards = cards(CookieManager.getInstance().getCookie(home));
        Network wifi = wifi();
        if (cards.length == 0 || wifi == null) return false;
        new Thread(() -> send(cards, wifi)).start();
        return true;
    }

    static String[] cards(String cookies) {
        Matcher found = CARDS.matcher(cookies == null ? "" : cookies);
        return found.find() ? found.group(1).split("-") : new String[0];
    }

    /** Six times 255, and then sixteen times the address of the card. */
    static byte[] signal(String card) {
        byte[] signal = new byte[6 + 16 * 6];
        for (int i = 0; i < signal.length; i++) {
            int at = (i % 6) * 2;
            signal[i] = i < 6 ? (byte) 0xff : (byte) Integer.parseInt(card.substring(at, at + 2), 16);
        }
        return signal;
    }

    private Network wifi() {
        for (Network network : networks.getAllNetworks()) {
            NetworkCapabilities can = networks.getNetworkCapabilities(network);
            if (can != null && can.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) && !can.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) return network;
        }
        return null;
    }

    private void send(String[] cards, Network wifi) {
        try (DatagramSocket socket = new DatagramSocket()) {
            socket.setBroadcast(true);
            wifi.bindSocket(socket);
            for (int round = 0; round < ROUNDS; round++) {
                for (InetAddress everyone : everyone(wifi)) {
                    for (String card : cards) {
                        byte[] signal = signal(card);
                        try {
                            socket.send(new DatagramPacket(signal, signal.length, everyone, PORT));
                        } catch (IOException e) {
                            // the other address, or the next round
                        }
                    }
                }
                Thread.sleep(BETWEEN_MS);
            }
        } catch (IOException | InterruptedException e) {
            // The Wi-Fi went away. The page offers to try again when the PC stays silent.
        }
    }

    /** The addresses that reach every device on this Wi-Fi. Some routers only pass one of the two on. */
    private List<InetAddress> everyone(Network wifi) throws IOException {
        List<InetAddress> addresses = new ArrayList<>();
        addresses.add(InetAddress.getByAddress(new byte[] {-1, -1, -1, -1}));
        LinkProperties link = networks.getLinkProperties(wifi);
        NetworkInterface card = link == null || link.getInterfaceName() == null ? null : NetworkInterface.getByName(link.getInterfaceName());
        if (card == null) return addresses;
        for (InterfaceAddress address : card.getInterfaceAddresses()) {
            if (address.getBroadcast() != null) addresses.add(address.getBroadcast());
        }
        return addresses;
    }
}
