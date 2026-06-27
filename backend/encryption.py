"""
encryption.py — AES-256-GCM symmetric file encryption
Each file gets a unique 256-bit key + 96-bit nonce.
The nonce is prepended to the ciphertext; the auth tag is appended by GCM automatically.
"""

import os
from cryptography.hazmat.primitives.ciphers.aead import AESGCM


def generate_key() -> bytes:
    """Generate a cryptographically secure 256-bit AES key."""
    return os.urandom(32)


def encrypt_file(plaintext: bytes, key: bytes) -> bytes:
    """
    Encrypt plaintext bytes with AES-256-GCM.
    Returns: nonce (12 bytes) + ciphertext+tag
    """
    aesgcm = AESGCM(key)
    nonce = os.urandom(12)
    ciphertext = aesgcm.encrypt(nonce, plaintext, None)  # no AAD
    return nonce + ciphertext


def decrypt_file(data: bytes, key: bytes) -> bytes:
    """
    Decrypt AES-256-GCM data.
    Expects: nonce (12 bytes) + ciphertext+tag
    Raises InvalidTag on tampering or wrong key.
    """
    aesgcm = AESGCM(key)
    nonce = data[:12]
    ciphertext = data[12:]
    return aesgcm.decrypt(nonce, ciphertext, None)


def key_to_hex(key: bytes) -> str:
    return key.hex()


def hex_to_key(hex_str: str) -> bytes:
    return bytes.fromhex(hex_str)