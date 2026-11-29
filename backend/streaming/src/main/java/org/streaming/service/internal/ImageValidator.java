package org.streaming.service.internal;

import java.util.Arrays;
import java.util.Map;
import org.springframework.stereotype.Component;
import org.springframework.util.MimeType;
import org.springframework.util.MimeTypeUtils;
import org.springframework.web.multipart.MultipartFile;
import org.streaming.exception.InvalidImageException;

@Component
public class ImageValidator {

    static final long MAX_SIZE_BYTES = 5L * 1024 * 1024;

    private static final MimeType WEBP = MimeType.valueOf("image/webp");

    private static final Map<MimeType, byte[]> SIGNATURES = Map.of(
            MimeTypeUtils.IMAGE_JPEG, new byte[]{(byte) 0xFF, (byte) 0xD8, (byte) 0xFF},
            MimeTypeUtils.IMAGE_PNG, new byte[]{(byte) 0x89, 'P', 'N', 'G'},
            WEBP, new byte[]{'R', 'I', 'F', 'F'}
    );

    public MimeType validate(MultipartFile image, byte[] content) {
        if (image == null || image.isEmpty()) {
            throw new InvalidImageException("Image file is required");
        }
        if (image.getSize() > MAX_SIZE_BYTES) {
            throw new InvalidImageException("Image must not be larger than 5 MB");
        }

        var mimeType = parse(image.getContentType());
        var signature = SIGNATURES.get(mimeType);
        if (signature == null) {
            throw new InvalidImageException("Only JPEG, PNG and WebP images are supported");
        }
        if (content.length < signature.length
                || !Arrays.equals(Arrays.copyOf(content, signature.length), signature)) {
            throw new InvalidImageException("File content does not match type " + mimeType);
        }
        return mimeType;
    }

    private MimeType parse(String contentType) {
        if (contentType == null) {
            throw new InvalidImageException("Image content type is missing");
        }
        try {
            var parsed = MimeTypeUtils.parseMimeType(contentType);
            return new MimeType(parsed.getType(), parsed.getSubtype());
        } catch (IllegalArgumentException e) {
            throw new InvalidImageException("Unknown content type " + contentType);
        }
    }
}
